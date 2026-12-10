import { describe, test, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import userModel from '../models/userModel.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
import { CHECKIN_RETAKE_DAYS, retakeRefusal } from '../utils/checkinTiming.js';
import { CHECKIN_RETAKE_DAYS as CLIENT_RETAKE_DAYS } from '../../client/src/utils/workload.js';
import { surveyDue, nextDueSurvey } from '../../client/src/features/checkin/surveyDue.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { validRegisterPayload } from './helpers/fixtures.js';
import { registerVerified } from './helpers/signUp.js';

vi.mock('../utils/emailService.js', () => ({
    sendWelcomeEmail: vi.fn().mockResolvedValue(undefined),
    sendVerifyEmailOtp: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetSuccessEmail: vi.fn().mockResolvedValue(undefined),
}));

beforeAll(connectTestDB);
beforeEach(clearTestDB);
afterAll(closeTestDB);

const signUp = async () => {
    const agent = request.agent(app);
    await registerVerified(agent, validRegisterPayload());
    agent.id = (await agent.get('/api/user/data')).body.userData._id;
    return agent;
};

const daysAgo = (days) => new Date(Date.now() - days * 86400000);

const KINDS = [
    { kind: 'pss', name: 'PSS-10', Model: PSSResponse, responses: Array(10).fill(2), field: 'lastPSSSubmission' },
    { kind: 'who', name: 'WHO-5', Model: WHOResponse, responses: Array(5).fill(3), field: 'lastWHOSubmission' },
];

describe('the retake wait', () => {
    test('the app and the server use the same number of days', () => {
        expect(CLIENT_RETAKE_DAYS).toBe(CHECKIN_RETAKE_DAYS);
    });

    test.each(KINDS)('$kind: a second check-in is refused with a plain message and nothing is saved', async ({ kind, name, Model, responses }) => {
        const alice = await signUp();
        const send = () => alice.post(`/api/surveys/${kind}`).send({ acknowledged: true, responses });
        expect((await send()).status).toBe(200);

        const again = await send();
        expect(again.status).toBe(409);
        expect(again.body).toEqual({
            success: false,
            code: 'retake_blocked',
            message: `You did a ${name} check-in today. You can't retake it within 7 days, so you can check in again in 7 days.`,
        });
        expect(await Model.countDocuments()).toBe(1);
    });

    test.each(KINDS)('$kind: it opens again after 7 days', async ({ kind, responses, field, Model }) => {
        const alice = await signUp();
        const send = () => alice.post(`/api/surveys/${kind}`).send({ acknowledged: true, responses });

        await userModel.findByIdAndUpdate(alice.id, { [field]: daysAgo(6) });
        expect((await send()).status).toBe(409);
        await userModel.findByIdAndUpdate(alice.id, { [field]: daysAgo(7) });
        expect((await send()).status).toBe(200);
        expect(await Model.countDocuments()).toBe(1);
    });

    test('one check-in does not block the other', async () => {
        const alice = await signUp();
        for (const { kind, responses } of KINDS) {
            expect((await alice.post(`/api/surveys/${kind}`).send({ acknowledged: true, responses })).status).toBe(200);
        }
    });

    test('days are Manila calendar days', () => {
        // 23:00 and 01:00 Manila: two hours apart but already the next day.
        const late = new Date('2026-03-01T23:00:00+08:00');
        expect(retakeRefusal('WHO-5', late, new Date('2026-03-02T01:00:00+08:00'))).toContain('yesterday');
        expect(retakeRefusal('WHO-5', late, new Date('2026-03-07T23:59:00+08:00'))).toContain('in 1 day.');
        expect(retakeRefusal('WHO-5', late, new Date('2026-03-08T00:01:00+08:00'))).toBeNull();
        expect(retakeRefusal('WHO-5', null)).toBeNull();
    });
});

describe('when a check-in is due (app)', () => {
    const now = new Date(2026, 5, 30, 12);
    const taken = (days) => new Date(2026, 5, 30 - days, 12).toISOString();

    test('both are due at first use, PSS-10 first, and neither is blocked', () => {
        const user = { createdAt: now.toISOString() };
        expect(nextDueSurvey(user, now)).toMatchObject({ kind: 'pss', due: true, blocked: false });
        expect(surveyDue('who', user, now)).toMatchObject({ due: true, dueInDays: 0, blocked: false });
    });

    test('PSS-10 comes back after 30 days and WHO-5 after 14', () => {
        const user = { lastPSSSubmission: taken(27), lastWHOSubmission: taken(14) };
        expect(surveyDue('pss', user, now)).toMatchObject({ due: false, dueInDays: 3 });
        expect(surveyDue('who', user, now)).toMatchObject({ due: true, dueInDays: 0 });
        expect(nextDueSurvey(user, now).kind).toBe('who');
    });

    test('blocked for 7 days after taking it', () => {
        expect(surveyDue('who', { lastWHOSubmission: taken(2) }, now)).toMatchObject({ blocked: true, retakeInDays: 5 });
        expect(surveyDue('who', { lastWHOSubmission: taken(7) }, now)).toMatchObject({ blocked: false, retakeInDays: 0 });
    });
});
