import { describe, test, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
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
    return agent;
};

const KINDS = [
    { kind: 'pss', Model: PSSResponse, responses: Array(10).fill(2) },
    { kind: 'who', Model: WHOResponse, responses: Array(5).fill(3) },
];

describe('taking a check-in again', () => {
    test.each(KINDS)('$kind: a second one the same day is saved too', async ({ kind, Model, responses }) => {
        const alice = await signUp();
        const send = () => alice.post(`/api/surveys/${kind}`).send({ acknowledged: true, responses });
        expect((await send()).status).toBe(200);
        expect((await send()).status).toBe(200);
        expect(await Model.countDocuments()).toBe(2);
    });
});

describe('when a check-in is due (app)', () => {
    const now = new Date(2026, 5, 30, 12);
    const taken = (days) => new Date(2026, 5, 30 - days, 12).toISOString();

    test('both are due at first use, PSS-10 first', () => {
        const user = { createdAt: now.toISOString() };
        expect(nextDueSurvey(user, now)).toMatchObject({ kind: 'pss', due: true });
        expect(surveyDue('who', user, now)).toMatchObject({ due: true, dueInDays: 0 });
    });

    test('PSS-10 comes back after 30 days and WHO-5 after 14', () => {
        const user = { lastPSSSubmission: taken(27), lastWHOSubmission: taken(14) };
        expect(surveyDue('pss', user, now)).toMatchObject({ due: false, dueInDays: 3 });
        expect(surveyDue('who', user, now)).toMatchObject({ due: true, dueInDays: 0 });
        expect(nextDueSurvey(user, now).kind).toBe('who');
    });
});
