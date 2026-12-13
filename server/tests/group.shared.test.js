import { describe, test, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { validRegisterPayload } from './helpers/fixtures.js';
import { registerVerified } from './helpers/signUp.js';
import groupMessageModel from '../models/groupMessageModel.js';
import scheduleModel from '../models/scheduleModel.js';
import reviewerModel from '../models/reviewerModel.js';
import taskModel from '../models/taskModel.js';
import { resetRateLimits } from '../utils/rateLimit.js';
import { manilaDay } from '../utils/activity.js';
import { addDaysIso } from '../utils/weekOverview.js';

vi.mock('../utils/emailService.js', () => ({
    sendWelcomeEmail: vi.fn().mockResolvedValue(undefined),
    sendVerifyEmailOtp: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetSuccessEmail: vi.fn().mockResolvedValue(undefined),
}));

beforeAll(connectTestDB);
beforeEach(async () => {
    await clearTestDB();
    resetRateLimits();
});
afterAll(closeTestDB);

const signUp = async (email, name) => {
    const agent = request.agent(app);
    await registerVerified(agent, validRegisterPayload({ email, name }));
    const me = await agent.get('/api/user/data');
    agent.id = me.body.userData._id;
    return agent;
};

const createGroup = async (owner, ...members) => {
    const group = (await owner.post('/api/groups').send({ name: 'Study Squad' })).body.group;
    for (const member of members) await member.post('/api/groups/join').send({ joinCode: group.joinCode });
    return group;
};

// alice owns the group; bob, carol and dan are members.
const setup = async () => {
    const alice = await signUp('alice@student.fatima.edu.ph', 'Alice');
    const bob = await signUp('bob@student.fatima.edu.ph', 'Bob');
    const carol = await signUp('carol@student.fatima.edu.ph', 'Carol');
    const dan = await signUp('dan@student.fatima.edu.ph', 'Dan');
    return { alice, bob, carol, dan, group: await createGroup(alice, bob, carol, dan) };
};

const send = (agent, group, body) => agent.post(`/api/groups/${group._id}/messages`).send(body);
const messagesOf = async (agent, group) => (await agent.get(`/api/groups/${group._id}/messages`)).body.messages;
const shared = (agent, group, query = {}) => agent.get(`/api/groups/${group._id}/shared`).query(query);

const makeTask = async (owner) => (await owner.post('/api/tasks').send({
    title: 'Lab report', course: 'IT 301', dueDate: addDaysIso(manilaDay(), 3), hours: 2,
})).body.task;

const shareTask = async (agent, group) => (await send(agent, group, { taskId: (await makeTask(agent))._id })).body.message;

const shareReviewer = async (agent, group) => {
    const reviewer = await reviewerModel.create({
        owner: agent.id, title: 'Networking basics', course: 'IT 301', status: 'ready',
        topics: [{ name: 'Routing', summary: 'Picking a path.' }],
        questions: [{ topic: 'Routing', prompt: 'What is DNS?', options: ['a', 'b', 'c', 'd'], correctIndex: 0, explanation: 'Names.', difficulty: 'easy' }],
    });
    return (await send(agent, group, { reviewerId: String(reviewer._id) })).body.message;
};

const shareTimetable = async (agent, group) => {
    const schedule = await scheduleModel.create({
        title: 'My 1st Sem', owner: agent.id, isMain: true,
        entries: [{ title: 'Networking', kind: 'class', days: [1], startTime: '08:00', endTime: '10:00' }],
    });
    return (await send(agent, group, { scheduleId: String(schedule._id) })).body.message;
};

const importTask = (agent, message, extra = {}) => agent.post('/api/tasks/import').send({ shareTag: message.task.shareTag, ...extra });
const save = (agent, group, message) => agent.post(`/api/groups/${group._id}/messages/${message._id}/save`);
const importTimetable = async (agent, group, message) => {
    const source = { groupId: group._id, messageId: message._id };
    const preview = await agent.post('/api/schedules/preview').send(source);
    return agent.post('/api/schedules/import').send({ ...source, selections: [{ id: preview.body.entries[0]._id }] });
};

const addedOn = (messages) => Object.fromEntries(messages.map((m) => [m.type, m.added]));
const updatedAtOf = async (message) => (await groupMessageModel.findById(message._id).lean()).updatedAt.getTime();

describe('added counts on cards', () => {
    test('count the members besides the sender who have a copy, and follow who is in the group', async () => {
        const { alice, bob, carol, dan, group } = await setup();
        const task = await shareTask(alice, group);
        const reviewer = await shareReviewer(alice, group);
        const timetable = await shareTimetable(alice, group);
        expect(task.added).toEqual({ count: 0, of: 3 });

        for (const member of [bob, carol]) {
            expect((await importTask(member, task)).status).toBe(200);
            expect((await save(member, group, reviewer)).status).toBe(201);
            expect((await importTimetable(member, group, timetable)).status).toBe(201);
        }

        const two = { count: 2, of: 3 };
        for (const viewer of [alice, dan]) {
            expect(addedOn(await messagesOf(viewer, group))).toEqual({ task: two, reviewer: two, schedule: two });
        }
        expect((await messagesOf(bob, group)).every((m) => m.addedByMe)).toBe(true);
        expect((await messagesOf(dan, group)).some((m) => m.addedByMe)).toBe(false);

        await bob.post('/api/groups/leave').send({ groupId: group._id });
        const one = { count: 1, of: 2 };
        expect(addedOn(await messagesOf(alice, group))).toEqual({ task: one, reviewer: one, schedule: one });
    });

    test('are zero of zero once the sender has left', async () => {
        const { alice, bob, carol, group } = await setup();
        const task = await shareTask(bob, group);
        await importTask(carol, task);
        await bob.post('/api/groups/leave').send({ groupId: group._id });

        expect((await messagesOf(alice, group))[0].added).toEqual({ count: 0, of: 0 });
    });
});

describe('a card that cannot be marked as changed', () => {
    test('is logged, and the copy is still reported as added', async () => {
        const { alice, bob, group } = await setup();
        const task = await shareTask(alice, group);
        const reviewer = await shareReviewer(alice, group);
        const timetable = await shareTimetable(alice, group);
        const update = vi.spyOn(groupMessageModel, 'updateOne').mockRejectedValue(new Error('db down'));
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});

        expect((await importTask(bob, task, { groupId: group._id, messageId: task._id })).status).toBe(200);
        expect((await save(bob, group, reviewer)).status).toBe(201);
        expect((await importTimetable(bob, group, timetable)).status).toBe(201);
        expect(log.mock.calls.filter(([label]) => label === 'touchCard error:')).toHaveLength(3);

        update.mockRestore();
        log.mockRestore();
    });
});

describe('live changes', () => {
    // The poll looks a little further back than `since`, so the message is aged past that first.
    const poll = async (agent, group, last, since) => (await agent.get(`/api/groups/${group._id}/messages`)
        .query({ after: last._id, since })).body.changes;
    const age = (message) => groupMessageModel.updateOne(
        { _id: message._id }, { updatedAt: new Date(Date.now() - 60000) }, { timestamps: false }
    );

    const kinds = [
        ['a saved reviewer', shareReviewer, (agent, group, message) => save(agent, group, message)],
        ['an imported timetable', shareTimetable, importTimetable],
        ['an imported task', shareTask, (agent, group, message) => importTask(agent, message, { groupId: group._id, messageId: message._id })],
    ];

    test.each(kinds)('a poll gets the new count after %s', async (name, share, add) => {
        const { alice, bob, group } = await setup();
        const message = await share(alice, group);
        await age(message);
        const since = new Date().toISOString();
        expect(await poll(alice, group, message, since)).toEqual([]);

        await add(bob, group, message);

        const changes = await poll(alice, group, message, since);
        expect(changes).toEqual([{ _id: message._id, reactions: [], deleted: false, live: { added: { count: 1, of: 3 } } }]);
    });

    test('a task import that does not name its card touches nothing', async () => {
        const { alice, bob, carol, dan, group } = await setup();
        const message = await shareTask(alice, group);
        const other = await shareReviewer(alice, group);
        const elsewhere = await createGroup(dan);
        const foreign = await shareTask(dan, elsewhere);
        const before = await Promise.all([message, other, foreign].map(updatedAtOf));

        expect((await importTask(bob, message)).status).toBe(200);
        // Not a member of that group, and a card that isn't this task.
        expect((await importTask(carol, message, { groupId: elsewhere._id, messageId: foreign._id })).status).toBe(200);
        await taskModel.deleteMany({ owner: carol.id });
        expect((await importTask(carol, message, { groupId: group._id, messageId: other._id })).status).toBe(200);
        await taskModel.deleteMany({ owner: carol.id });
        expect((await importTask(carol, message, { groupId: group._id, messageId: foreign._id })).status).toBe(200);
        await taskModel.deleteMany({ owner: carol.id });
        expect((await importTask(carol, message, { groupId: 'nope', messageId: 'nope' })).status).toBe(200);

        expect(await Promise.all([message, other, foreign].map(updatedAtOf))).toEqual(before);
    });
});

describe('the Shared list', () => {
    test('lists only cards, newest first, by kind', async () => {
        const { alice, bob, group } = await setup();
        const task = await shareTask(alice, group);
        await send(bob, group, { text: 'thanks' });
        const reviewer = await shareReviewer(alice, group);
        const timetable = await shareTimetable(alice, group);
        const gone = await shareTask(alice, group);
        await alice.delete(`/api/groups/${group._id}/messages/${gone._id}`);

        const idsFor = async (kind) => (await shared(bob, group, kind && { kind })).body.messages.map((m) => m._id);
        expect(await idsFor()).toEqual([timetable._id, reviewer._id, task._id]);
        expect(await idsFor('all')).toEqual([timetable._id, reviewer._id, task._id]);
        expect(await idsFor('tasks')).toEqual([task._id]);
        expect(await idsFor('study')).toEqual([reviewer._id]);
        expect(await idsFor('events')).toEqual([timetable._id]);
        expect(await idsFor('files')).toEqual([]);
        expect(await idsFor('polls')).toEqual([]);

        const first = (await shared(bob, group)).body.messages[0];
        expect(first).toMatchObject({ addedByMe: false, added: { count: 0, of: 3 }, sender: { name: 'Alice' } });
    });

    test('pages 30 at a time with before', async () => {
        const { alice, group } = await setup();
        const cards = await groupMessageModel.insertMany(Array.from({ length: 31 }, (_, i) => ({
            group: group._id, sender: alice.id, type: 'task', task: { shareTag: String(100000 + i), title: `Task ${i}` },
        })));

        const page = (await shared(alice, group)).body;
        expect(page.messages).toHaveLength(30);
        expect(page.hasMore).toBe(true);

        const rest = (await shared(alice, group, { before: page.messages.at(-1)._id })).body;
        expect(rest.messages.map((m) => m._id)).toEqual([String(cards[0]._id)]);
        expect(rest.hasMore).toBe(false);
    });

    test('is for members, and refuses bad ids and filters', async () => {
        const { alice, group } = await setup();
        const eve = await signUp('eve@student.fatima.edu.ph', 'Eve');

        expect((await shared(eve, group)).status).toBe(404);
        expect((await shared(alice, { _id: 'nope' })).status).toBe(404);
        expect((await shared(alice, group, { before: 'nope' })).status).toBe(404);
        expect((await shared(alice, group, { kind: 'constructor' })).status).toBe(400);
    });
});

describe('the card send limit', () => {
    test('stops the 31st card in a minute while text still sends', async () => {
        const { alice, group } = await setup();
        const task = await makeTask(alice);
        for (let i = 0; i < 30; i += 1) {
            expect((await send(alice, group, { taskId: task._id })).status).toBe(200);
        }

        const refused = await send(alice, group, { taskId: task._id });

        expect(refused.status).toBe(429);
        expect(refused.body.message).toBe('Slow down a little.');
        expect((await send(alice, group, { text: 'still here' })).status).toBe(200);
    });
});
