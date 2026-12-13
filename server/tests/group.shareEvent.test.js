import { describe, test, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { validRegisterPayload } from './helpers/fixtures.js';
import { registerVerified } from './helpers/signUp.js';
import groupMessageModel from '../models/groupMessageModel.js';
import scheduleModel from '../models/scheduleModel.js';
import notificationModel from '../models/notificationModel.js';
import { manilaDay } from '../utils/activity.js';
import { addDaysIso } from '../utils/weekOverview.js';

vi.mock('../utils/emailService.js', () => ({
    sendWelcomeEmail: vi.fn().mockResolvedValue(undefined),
    sendVerifyEmailOtp: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetSuccessEmail: vi.fn().mockResolvedValue(undefined),
}));

beforeAll(connectTestDB);
beforeEach(clearTestDB);
afterAll(closeTestDB);

const signUp = async (email, name) => {
    const agent = request.agent(app);
    await registerVerified(agent, validRegisterPayload({ email, name }));
    const me = await agent.get('/api/user/data');
    agent.id = me.body.userData._id;
    return agent;
};

// alice owns the group, bob is a member.
const setup = async () => {
    const alice = await signUp('alice@student.fatima.edu.ph', 'Alice');
    const bob = await signUp('bob@student.fatima.edu.ph', 'Bob');
    const group = (await alice.post('/api/groups').send({ name: 'Study Squad' })).body.group;
    await bob.post('/api/groups/join').send({ joinCode: group.joinCode });
    return { alice, bob, group };
};

const tomorrow = () => addDaysIso(manilaDay(), 1);
const exam = (extra = {}) => ({
    title: 'Networking midterm', kind: 'exam', date: tomorrow(), startTime: '08:00', endTime: '10:00',
    location: 'Rm 305', notes: 'Bring a calculator.', prepHours: 6, ...extra,
});

const makeTimetable = (owner, entry = exam(), extra = {}) => scheduleModel.create({
    title: 'My 1st Sem', owner: owner.id, isMain: true, entries: [entry], ...extra,
});

const send = (agent, group, body) => agent.post(`/api/groups/${group._id}/messages`).send(body);
const share = (agent, group, schedule, entryId = schedule.entries[0]._id) =>
    send(agent, group, { entry: { scheduleId: String(schedule._id), entryId: String(entryId) } });
const messagesOf = async (agent, group) => (await agent.get(`/api/groups/${group._id}/messages`)).body.messages;

describe('sharing an exam or event', () => {
    test('posts a snapshot without the picture or subject, and notifies the group', async () => {
        const { alice, bob, group } = await setup();
        const schedule = await makeTimetable(alice, exam({ image: 'data:image/png;base64,AAAA', subject: '0'.repeat(24) }));

        const sent = await share(alice, group, schedule);

        expect(sent.status).toBe(200);
        expect(sent.body.message).toMatchObject({
            type: 'event',
            addedByMe: false,
            event: {
                _id: String(schedule.entries[0]._id), title: 'Networking midterm', kind: 'exam', date: tomorrow(),
                location: 'Rm 305', notes: 'Bring a calculator.', prepHours: 6, image: '', subject: null, copyOf: null,
            },
        });
        const notice = await notificationModel.findOne({ recipient: bob.id, type: 'group_share' }).lean();
        expect(notice.message).toBe('Alice shared an exam: Networking midterm');
    });

    test('a groupmate adds it to their main timetable once', async () => {
        const { alice, bob, group } = await setup();
        const schedule = await makeTimetable(alice);
        const messageId = (await share(alice, group, schedule)).body.message._id;
        const source = { groupId: group._id, messageId };

        const preview = await bob.post('/api/schedules/preview').send(source);
        expect(preview.status).toBe(200);
        expect(preview.body.source.alreadyAdded).toBe(false);
        expect(preview.body.entries).toHaveLength(1);

        const imported = await bob.post('/api/schedules/import').send({ ...source, selections: [{ id: preview.body.entries[0]._id }] });
        expect(imported.status).toBe(201);
        const main = await scheduleModel.findOne({ owner: bob.id, isMain: true }).lean();
        expect(main.entries).toHaveLength(1);
        expect(main.entries[0]).toMatchObject({ title: 'Networking midterm', date: tomorrow(), subject: null });

        const [card] = await messagesOf(bob, group);
        expect(card.addedByMe).toBe(true);
        expect((await bob.post('/api/schedules/preview').send(source)).body.source.alreadyAdded).toBe(true);
    });

    test('only your own personal timetables', async () => {
        const { alice, bob, group } = await setup();
        const bobs = await makeTimetable(bob);
        const groups = await makeTimetable(alice, exam(), { isMain: false, group: group._id });

        expect((await share(alice, group, bobs)).status).toBe(404);
        expect((await share(alice, group, groups)).status).toBe(404);
        expect((await share(bob, group, bobs, '0'.repeat(24))).status).toBe(404);
        expect((await send(alice, group, { entry: 'nonsense' })).status).toBe(404);
        expect(await groupMessageModel.countDocuments()).toBe(0);
    });

    test.each([
        ['a class', { kind: 'class' }, 'Only one-off exams and events can be shared.'],
        ['a recurring event', { kind: 'event', date: '', days: [1] }, 'Only one-off exams and events can be shared.'],
        ["yesterday's exam", { date: addDaysIso(manilaDay(), -1) }, 'That date has passed.'],
    ])('refuses %s', async (_, extra, message) => {
        const { alice, group } = await setup();
        const res = await share(alice, group, await makeTimetable(alice, exam(extra)));
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(message);
    });

    test.each(['title', 'location', 'notes'])('a family-friendly group filters the %s', async (field) => {
        const { alice, group } = await setup();
        await alice.patch(`/api/groups/${group._id}`).send({ familyFriendly: true });
        const res = await share(alice, group, await makeTimetable(alice, exam({ [field]: 'fuck this' })));
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('family_filter');
    });

    test('deleting the message removes the snapshot', async () => {
        const { alice, group } = await setup();
        const messageId = (await share(alice, group, await makeTimetable(alice))).body.message._id;

        expect((await alice.delete(`/api/groups/${group._id}/messages/${messageId}`)).status).toBe(200);

        const stored = await groupMessageModel.findById(messageId).lean();
        expect(stored.type).toBe('deleted');
        expect(stored.event).toBeUndefined();
    });

    test('the week overview says which entries are the student\'s own', async () => {
        const { alice, group } = await setup();
        await makeTimetable(alice);
        await makeTimetable(alice, exam({ title: 'Group review' }), { isMain: false, group: group._id });

        const week = await alice.get(`/api/schedules/week?start=${manilaDay()}`);

        const own = Object.fromEntries(week.body.upcomingExams.map((e) => [e.title, e.own]));
        expect(own).toEqual({ 'Networking midterm': true, 'Group review': false });
        expect(week.body.days[1].entries.find((e) => e.title === 'Networking midterm').own).toBe(true);
    });
});
