import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';

vi.mock('../utils/googleAuth.js', () => ({ verifyGoogleIdToken: vi.fn() }));
vi.mock('../utils/emailService.js', () => ({
    sendWelcomeEmail: vi.fn().mockResolvedValue(undefined),
    sendVerifyEmailOtp: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetSuccessEmail: vi.fn().mockResolvedValue(undefined),
    sendOwnerAlertEmail: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../utils/holidays.js', () => ({ fetchPublicHolidays: vi.fn().mockResolvedValue([]) }));

import { verifyGoogleIdToken } from '../utils/googleAuth.js';
import app from '../app.js';
import userModel from '../models/userModel.js';
import subjectModel from '../models/subjectModel.js';
import taskModel from '../models/taskModel.js';
import taskShareModel from '../models/taskShareModel.js';
import reviewerModel from '../models/reviewerModel.js';
import reviewerAttemptModel from '../models/reviewerAttemptModel.js';
import flashcardDeckModel from '../models/flashcardDeckModel.js';
import flashcardModel from '../models/flashcardModel.js';
import aiRequestModel from '../models/aiRequestModel.js';
import scheduleModel from '../models/scheduleModel.js';
import groupModel from '../models/groupMode.js';
import groupMessageModel from '../models/groupMessageModel.js';
import groupTaskModel from '../models/groupTaskModel.js';
import classChoiceModel from '../models/classChoiceModel.js';
import classProposalModel from '../models/classProposalModel.js';
import notificationModel from '../models/notificationModel.js';
import pushSubscriptionModel from '../models/pushSubscriptionModel.js';
import Friend from '../models/Friend.js';
import feedbackModel from '../models/feedbackModel.js';
import fileFolderModel from '../models/fileFolderModel.js';
import fileUsageModel from '../models/fileUsageModel.js';
import workloadSnapshotModel from '../models/workloadSnapshotModel.js';
import faceReadingModel from '../models/faceReadingModel.js';
import { FACE_MODEL_VERSIONS } from '../utils/faceCheck.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
import { USER_DATA } from '../utils/userData.js';
import { deleteAccount, soleOwnerFilter } from '../utils/accountDeletion.js';
import { removeGroupData } from '../utils/groupCascade.js';
import { storeFile } from '../utils/storedFiles.js';
import { reloadFileLimits, setFileLimitsForTests } from '../utils/fileLimits.js';
import { setFileStoreForTests } from '../utils/fileStore.js';
import { createMemoryStore } from '../utils/fileStores/memoryStore.js';
import { resetRateLimits } from '../utils/rateLimit.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { validRegisterPayload } from './helpers/fixtures.js';
import { registerVerified } from './helpers/signUp.js';

const PASSWORD = validRegisterPayload().password;
const THUMBS_UP = '\u{1F44D}';

let store;
beforeAll(connectTestDB);
beforeEach(async () => {
    await clearTestDB();
    resetRateLimits();
    verifyGoogleIdToken.mockReset();
    setFileLimitsForTests({});
    store = createMemoryStore();
    setFileStoreForTests(store);
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
    reloadFileLimits();
    await closeTestDB();
});

const signUp = async (handle, name) => {
    const agent = request.agent(app);
    await registerVerified(agent, validRegisterPayload({ email: `${handle}@student.fatima.edu.ph`, name }));
    agent.id = (await agent.get('/api/user/data')).body.userData._id;
    return agent;
};

const cookieOf = (id) => `token=${jwt.sign({ id: String(id) }, process.env.JWT_SECRET)}`;
const removeAccount = (agent, body) => agent.delete('/api/user/account').send(body);

// Every USER_DATA path (but the reaction maps) that still holds the id.
const leftovers = async (id) => {
    const found = [];
    for (const { model, field } of USER_DATA.filter((entry) => !entry.field.includes('$*'))) {
        if (await model.countDocuments({ [field]: id })) found.push(`${model.modelName}.${field}`);
    }
    return found;
};

const makeGroup = async (owner, members = [], name = 'Study Squad') => {
    const { group } = (await owner.post('/api/groups').send({ name })).body;
    for (const member of members) await member.post('/api/groups/join').send({ joinCode: group.joinCode });
    return group;
};
const makeAdmin = (owner, group, member) => owner.post(`/api/groups/${group._id}/admins`).send({ userId: member.id });
const makeGroupTimetable = async (owner, group) => (await owner.post(`/api/groups/${group._id}/timetable`)).body.timetable;
const send = async (agent, group, body) => (await agent.post(`/api/groups/${group._id}/messages`).send(body)).body.message;
const react = (agent, group, message) => agent.put(`/api/groups/${group._id}/messages/${message._id}/reactions`).send({ emoji: THUMBS_UP, on: true });
const ids = (list) => list.map(String);
const lean = (model, id) => model.findById(id).lean();

const makeReviewer = (owner) => reviewerModel.create({
    owner: owner.id,
    title: 'Networks ch. 3',
    course: 'IT 301',
    source: { type: 'notes', chars: 500 },
    status: 'ready',
    version: 1,
    summary: 'How packets find their way.',
    topics: [{ name: 'Routing', summary: 'Picking a path.', parts: [1] }],
    questions: [{ topic: 'Routing', prompt: 'What forwards packets?', options: ['Router', 'Hub', 'Cable', 'Port'], correctIndex: 0 }],
});
const makeDeck = async (owner) => {
    const deck = await flashcardDeckModel.create({ owner: owner.id, title: 'Routing terms' });
    await flashcardModel.create({ owner: owner.id, deck: deck._id, term: 'Hop', answer: 'One router on the way' });
    return deck;
};
const timetableFor = (owner, extra = {}) => scheduleModel.create({ title: 'My week', owner: owner.id, ...extra });

describe('DELETE /api/user/account', () => {
    test('1. data really gone: every USER_DATA path is empty, files and storage given back', async () => {
        const maria = await signUp('maria', 'Maria');
        const jose = await signUp('jose', 'Jose');

        await subjectModel.create({ owner: maria.id, name: 'Web Systems' });
        await taskModel.create({ owner: maria.id, title: 'Problem set', dueDate: new Date('2030-01-15') });
        const reviewer = await makeReviewer(maria);
        await reviewerAttemptModel.create({ user: maria.id, reviewer: reviewer._id, version: 1 });
        await makeDeck(maria);
        await aiRequestModel.create({ user: maria.id });
        await PSSResponse.create({ user: maria.id, score: 12, responses: Array(10).fill(1) });
        await WHOResponse.create({ user: maria.id, score: 60, responses: Array(5).fill(3) });
        await workloadSnapshotModel.create({ user: maria.id, day: '2026-12-09', score: 70, loadScore: 55 });
        await faceReadingModel.create({ user: maria.id, tension: 40, blinkPerMin: 15, quality: 0.9, modelVersion: FACE_MODEL_VERSIONS[0] });
        await pushSubscriptionModel.create({ user: maria.id, endpoint: 'https://push.example.com/maria', keys: { p256dh: 'key', auth: 'auth' } });
        await notificationModel.create({ recipient: maria.id, type: 'friend_request', message: 'Hi Maria' });
        await notificationModel.create({ recipient: jose.id, sender: maria.id, type: 'friend_request', message: 'Maria sent you a request' });
        await Friend.create({ user: maria.id, friend: jose.id, status: 'accepted' });
        await Friend.create({ user: jose.id, friend: maria.id, status: 'pending' });
        await userModel.updateOne({ _id: jose.id }, { $push: { friends: maria.id } });
        await feedbackModel.create({ user: maria.id, kind: 'idea', message: 'A dark mode for the planner would help.' });
        const file = await storeFile({ ownerId: maria.id, scope: 'library', file: { buffer: Buffer.alloc(40, 1), name: 'notes.pdf', ext: 'pdf', mimeType: 'application/pdf' } });
        await fileFolderModel.create({ owner: maria.id, name: 'Week 1', nameKey: 'week 1' });
        await timetableFor(maria);
        const joses = await timetableFor(jose, { title: 'BSIT 3-1', collaborators: [{ user: maria.id, role: 'viewer' }] });
        await classChoiceModel.create({ schedule: joses._id, user: maria.id });
        await classProposalModel.create({ schedule: joses._id, entry: new mongoose.Types.ObjectId(), title: 'Web Systems', proposer: maria.id, fields: {}, base: {} });
        const group = await makeGroup(jose, [maria]);
        await send(maria, group, { text: 'hello' });
        // A group she left earlier still holds her reaction.
        const left = await makeGroup(jose, [maria], 'Old group');
        const oldMessage = await send(jose, left, { text: 'old news' });
        await react(maria, left, oldMessage);
        await react(jose, left, oldMessage);
        await maria.post('/api/groups/leave').send({ groupId: left._id });
        expect(ids((await lean(groupModel, left._id)).members)).toEqual([jose.id]);

        const storageBefore = (await fileUsageModel.findById('storage').lean()).bytes;
        expect(store.size()).toBe(1);
        expect((await leftovers(maria.id)).length).toBeGreaterThan(20);

        const res = await removeAccount(maria, { password: PASSWORD });
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ success: true });

        expect(await leftovers(maria.id)).toEqual([]);
        expect((await lean(groupMessageModel, oldMessage._id)).reactions).toEqual({ [THUMBS_UP]: [new mongoose.Types.ObjectId(jose.id)] });
        expect(await userModel.exists({ _id: maria.id })).toBeNull();
        expect(store.size()).toBe(0);
        expect((await fileUsageModel.findById('storage').lean()).bytes).toBe(storageBefore - file.bytes);
    });

    test('2. clears the session cookie', async () => {
        const maria = await signUp('maria', 'Maria');
        const res = await removeAccount(maria, { password: PASSWORD });

        const cookie = res.headers['set-cookie'].find((line) => line.startsWith('token='));
        expect(cookie).toMatch(/^token=;/);
        const expires = Date.parse(cookie.match(/Expires=([^;]+)/)[1]);
        expect(expires).toBeLessThan(Date.now());
        expect((await maria.get('/api/user/data')).body.success).toBe(false);
    });

    test('3. a wrong password is refused and nothing changes', async () => {
        const maria = await signUp('maria', 'Maria');
        const jose = await signUp('jose', 'Jose');
        await maria.post('/api/tasks').send({ title: 'Problem set', dueDate: '2030-01-15' });
        const group = await makeGroup(jose, [maria]);
        const tasks = await taskModel.countDocuments({ owner: maria.id });

        const res = await removeAccount(maria, { password: 'WrongPassword1' });
        expect(res.status).toBe(400);
        expect(res.body).toMatchObject({ success: false, code: 'wrong_password', message: "That password isn't right." });
        expect(res.headers['set-cookie']).toBeUndefined();
        expect(await userModel.exists({ _id: maria.id })).not.toBeNull();
        expect(await taskModel.countDocuments({ owner: maria.id })).toBe(tasks);
        expect(ids((await lean(groupModel, group._id)).members)).toContain(maria.id);
        expect((await maria.get('/api/user/data')).body.success).toBe(true);
    });

    test('4. a missing password is refused and nothing changes', async () => {
        const maria = await signUp('maria', 'Maria');
        for (const body of [{}, { password: '' }, { password: { $ne: '' } }]) {
            const res = await removeAccount(maria, body);
            expect(res.status).toBe(400);
            expect(res.body.message).toBe('Enter your password.');
        }
        expect(await userModel.exists({ _id: maria.id })).not.toBeNull();
    });

    test('4b. a signed-out request deletes nothing', async () => {
        const maria = await signUp('maria', 'Maria');
        const res = await request(app).delete('/api/user/account').send({ password: PASSWORD });
        expect(res.body.success).toBe(false);
        expect(await userModel.exists({ _id: maria.id })).not.toBeNull();
    });

    test('5. after five tries the sixth is refused, even with the right password', async () => {
        const maria = await signUp('maria', 'Maria');
        for (let i = 0; i < 5; i += 1) {
            expect((await removeAccount(maria, { password: 'WrongPassword1' })).status).toBe(400);
        }
        const res = await removeAccount(maria, { password: PASSWORD });
        expect(res.status).toBe(429);
        expect(res.body.message).toBe('Too many tries. Wait 15 minutes and try again.');
        expect(await userModel.exists({ _id: maria.id })).not.toBeNull();
    });
});

describe('Google-only accounts', () => {
    const googleUser = () => userModel.create({
        name: 'Gabi', email: 'gabi@gmail.com', password: '$2a$10$randomhashforgoogleaccount', passwordSet: false, googleId: 'g-1', authProvider: 'google', isAccountVerified: true,
    });
    const nowSeconds = () => Math.floor(Date.now() / 1000);
    const asGoogle = (sub, iat = nowSeconds()) => verifyGoogleIdToken.mockResolvedValue({ getPayload: () => ({ sub, iat }) });
    const removeAs = (user, body) => request(app).delete('/api/user/account').set('Cookie', cookieOf(user._id)).send(body);

    test('6. the right Google account deletes it', async () => {
        const user = await googleUser();
        asGoogle('g-1');
        const res = await removeAs(user, { googleCredential: 'google-id-token' });
        expect(res.status).toBe(200);
        expect(verifyGoogleIdToken).toHaveBeenCalledWith('google-id-token');
        expect(await userModel.exists({ _id: user._id })).toBeNull();
    });

    test('7. another Google account is refused', async () => {
        const user = await googleUser();
        asGoogle('g-2');
        const res = await removeAs(user, { googleCredential: 'google-id-token' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('wrong_google');
        expect(await userModel.exists({ _id: user._id })).not.toBeNull();
    });

    test('7b. a Google token that fails to verify is refused', async () => {
        const user = await googleUser();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        verifyGoogleIdToken.mockRejectedValue(new Error('Token used too late'));
        const res = await removeAs(user, { googleCredential: 'google-id-token' });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Google couldn't confirm it's you. Try again.");
        expect(await userModel.exists({ _id: user._id })).not.toBeNull();
    });

    test('7c. a Google sign-in older than five minutes is refused, a fresh one passes', async () => {
        const user = await googleUser();
        asGoogle('g-1', nowSeconds() - 6 * 60);
        const old = await removeAs(user, { googleCredential: 'google-id-token' });
        expect(old.status).toBe(400);
        expect(old.body).toMatchObject({ code: 'wrong_google', message: "Google couldn't confirm it's you. Try again." });
        expect(await userModel.exists({ _id: user._id })).not.toBeNull();

        asGoogle('g-1', nowSeconds() - 60);
        expect((await removeAs(user, { googleCredential: 'google-id-token' })).status).toBe(200);
        expect(await userModel.exists({ _id: user._id })).toBeNull();
    });

    test('8. each account only takes its own kind of proof', async () => {
        const user = await googleUser();
        asGoogle('g-1');
        const withPassword = await removeAs(user, { password: PASSWORD });
        expect(withPassword.status).toBe(400);
        expect(withPassword.body.message).toBe('Confirm with Google first.');
        expect(await userModel.exists({ _id: user._id })).not.toBeNull();

        const maria = await signUp('maria', 'Maria');
        await userModel.updateOne({ _id: maria.id }, { googleId: 'g-1' });
        const withGoogle = await removeAccount(maria, { googleCredential: 'google-id-token' });
        expect(withGoogle.status).toBe(400);
        expect(withGoogle.body.message).toBe('Enter your password.');
        expect(await userModel.exists({ _id: maria.id })).not.toBeNull();
        expect(verifyGoogleIdToken).not.toHaveBeenCalled();
    });

    test('8b. an account with neither a password nor Google is told to set a password', async () => {
        const user = await userModel.create({ name: 'Nora', email: 'nora@gmail.com', password: '$2a$10$randomhash', passwordSet: false, isAccountVerified: true });
        const res = await removeAs(user, { googleCredential: 'google-id-token' });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Set a password first, then delete your account.');
        expect(await userModel.exists({ _id: user._id })).not.toBeNull();
    });
});

describe('groups', () => {
    test('9. a group passes to its first other admin, with its timetable', async () => {
        const maria = await signUp('maria', 'Maria');
        const jose = await signUp('jose', 'Jose');
        const ana = await signUp('ana', 'Ana');
        const group = await makeGroup(maria, [jose, ana]);
        await makeAdmin(maria, group, jose);
        const timetable = await makeGroupTimetable(maria, group);

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);

        const after = await lean(groupModel, group._id);
        expect(String(after.admin)).toBe(jose.id);
        expect(ids(after.admins)).toEqual([]);
        expect(ids(after.members)).toEqual([jose.id, ana.id]);
        const plan = await lean(scheduleModel, timetable._id);
        expect(String(plan.owner)).toBe(jose.id);
        expect(plan.collaborators.map(({ user, role }) => ({ user: String(user), role }))).toEqual([{ user: ana.id, role: 'viewer' }]);
        // Ana's join notice stays; the owner notice names nobody.
        const notices = await notificationModel.find({ recipient: jose.id, type: 'group_member', sender: null }).lean();
        expect(notices.map((n) => n.message)).toEqual(["You're now the owner of this group. Its previous owner deleted their account."]);
    });

    test('9b. an admin who is no longer a member is skipped', async () => {
        const maria = await signUp('maria', 'Maria');
        const jose = await signUp('jose', 'Jose');
        const ana = await signUp('ana', 'Ana');
        const group = await makeGroup(maria, [jose, ana]);
        await makeAdmin(maria, group, jose);
        await groupModel.updateOne({ _id: group._id }, { $pull: { members: new mongoose.Types.ObjectId(jose.id) } });

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);

        const after = await lean(groupModel, group._id);
        expect(String(after.admin)).toBe(ana.id);
        expect(ids(after.members)).toEqual([ana.id]);
    });

    test('9c. a retry after the chosen owner left hands everything to a current member', async () => {
        const maria = await signUp('maria', 'Maria');
        const jose = await signUp('jose', 'Jose');
        const ana = await signUp('ana', 'Ana');
        const group = await makeGroup(maria, [jose, ana]);
        await makeAdmin(maria, group, jose);
        const timetable = await makeGroupTimetable(maria, group);
        // The first run stopped right after moving the timetable to Jose; then Jose left the group.
        await scheduleModel.updateOne({ _id: timetable._id }, { $set: { owner: new mongoose.Types.ObjectId(jose.id) } });
        expect((await jose.post('/api/groups/leave').send({ groupId: group._id })).body.success).toBe(true);

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);

        const after = await lean(groupModel, group._id);
        expect(String(after.admin)).toBe(ana.id);
        expect(ids(after.members)).toEqual([ana.id]);
        const plan = await lean(scheduleModel, timetable._id);
        expect(String(plan.owner)).toBe(ana.id);
        expect(plan.collaborators).toEqual([]);
    });

    test('10. with no other admin, the earliest member gets the group', async () => {
        const maria = await signUp('maria', 'Maria');
        const ana = await signUp('ana', 'Ana');
        const ben = await signUp('ben', 'Ben');
        const group = await makeGroup(maria, [ana, ben]);

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);

        const after = await lean(groupModel, group._id);
        expect(String(after.admin)).toBe(ana.id);
        expect(ids(after.members)).toEqual([ana.id, ben.id]);
    });

    test('11b. a group someone joined meanwhile is not deleted', async () => {
        const maria = await signUp('maria', 'Maria');
        const ana = await signUp('ana', 'Ana');
        const group = await makeGroup(maria, [ana]);
        const timetable = await makeGroupTimetable(maria, group);
        await classChoiceModel.create({ schedule: timetable._id, user: ana.id });

        expect(await removeGroupData(group._id, soleOwnerFilter(new mongoose.Types.ObjectId(maria.id)))).toBeNull();

        expect(await groupModel.exists({ _id: group._id })).not.toBeNull();
        expect(await scheduleModel.exists({ _id: timetable._id })).not.toBeNull();
        expect(await classChoiceModel.countDocuments({ schedule: timetable._id })).toBe(1);
    });

    test('11. a group with nobody else in it goes, with its messages, tasks and timetable', async () => {
        const maria = await signUp('maria', 'Maria');
        const group = await makeGroup(maria);
        const timetable = await makeGroupTimetable(maria, group);
        await send(maria, group, { text: 'note to self' });
        await groupTaskModel.create({ group: group._id, title: 'Report', dueDate: new Date('2030-01-15'), createdBy: maria.id });

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);

        expect(await groupModel.exists({ _id: group._id })).toBeNull();
        expect(await groupMessageModel.countDocuments({ group: group._id })).toBe(0);
        expect(await groupTaskModel.countDocuments({ group: group._id })).toBe(0);
        expect(await scheduleModel.exists({ _id: timetable._id })).toBeNull();
    });

    test("12. leaving someone else's group takes only her out", async () => {
        const jose = await signUp('jose', 'Jose');
        const maria = await signUp('maria', 'Maria');
        const ana = await signUp('ana', 'Ana');
        const group = await makeGroup(jose, [maria, ana]);
        await makeAdmin(jose, group, maria);
        const timetable = await makeGroupTimetable(jose, group);
        const message = await send(jose, group, { text: 'welcome' });
        const task = await groupTaskModel.create({ group: group._id, title: 'Report', dueDate: new Date('2030-01-15'), createdBy: jose.id });
        const [messageBefore, taskBefore] = await Promise.all([lean(groupMessageModel, message._id), lean(groupTaskModel, task._id)]);

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);

        const after = await lean(groupModel, group._id);
        expect(String(after.admin)).toBe(jose.id);
        expect(ids(after.members)).toEqual([jose.id, ana.id]);
        expect(ids(after.admins)).toEqual([]);
        const plan = await lean(scheduleModel, timetable._id);
        expect(String(plan.owner)).toBe(jose.id);
        expect(ids(plan.collaborators.map((c) => c.user))).toEqual([ana.id]);
        expect(await lean(groupMessageModel, message._id)).toEqual(messageBefore);
        expect(await lean(groupTaskModel, task._id)).toEqual(taskBefore);
    });

    test('13. her messages stay without her name, her reactions go, others are untouched', async () => {
        const jose = await signUp('jose', 'Jose');
        const maria = await signUp('maria', 'Maria');
        const group = await makeGroup(jose, [maria]);
        const mine = await timetableFor(maria, {
            title: 'Maria week', isMain: true, entries: [{ title: 'Web Systems', kind: 'class', days: [1], startTime: '08:00', endTime: '10:00' }],
        });
        const text = await send(maria, group, { text: 'hello' });
        const shared = await send(maria, group, { scheduleId: String(mine._id) });
        const reacted = await send(jose, group, { text: 'see you' });
        const plain = await send(jose, group, { text: 'room 305' });
        await react(maria, group, reacted);
        await react(jose, group, reacted);
        expect((await lean(groupMessageModel, shared._id)).schedule.ownerName).toBe('Maria');
        const plainBefore = await lean(groupMessageModel, plain._id);

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);

        const [textAfter, sharedAfter] = await Promise.all([lean(groupMessageModel, text._id), lean(groupMessageModel, shared._id)]);
        expect(textAfter.sender).toBeNull();
        expect(textAfter.text).toBe('hello');
        expect(sharedAfter.sender).toBeNull();
        expect(sharedAfter.schedule.ownerName).toBeUndefined();
        expect((await lean(groupMessageModel, reacted._id)).reactions).toEqual({ [THUMBS_UP]: [new mongoose.Types.ObjectId(jose.id)] });
        expect(await lean(groupMessageModel, plain._id)).toEqual(plainBefore);

        const res = await jose.get(`/api/groups/${group._id}/messages`);
        expect(res.status).toBe(200);
        expect(res.body.messages).toHaveLength(4);
    });

    test("14. copies others saved of her shared things stay, and her task template stays importable", async () => {
        const maria = await signUp('maria', 'Maria');
        const jose = await signUp('jose', 'Jose');
        const ana = await signUp('ana', 'Ana');
        const group = await makeGroup(maria, [jose, ana]);
        const reviewer = await makeReviewer(maria);
        const subject = (await maria.post('/api/subjects').send({ name: 'Web Systems', code: 'IT 304', classTimes: [] })).body.subject;
        const deck = await makeDeck(maria);
        const task = (await maria.post('/api/tasks').send({ title: 'Problem set', dueDate: '2030-01-15' })).body.task;

        for (const body of [{ reviewerId: String(reviewer._id) }, { subjectId: subject._id }, { deckId: String(deck._id) }]) {
            const message = await send(maria, group, body);
            expect((await jose.post(`/api/groups/${group._id}/messages/${message._id}/save`)).body.success).toBe(true);
        }
        const taskMessage = await send(maria, group, { taskId: task._id });
        expect((await jose.post('/api/tasks/import').send({ shareTag: taskMessage.task.shareTag })).body.success).toBe(true);

        const counts = () => Promise.all([reviewerModel, subjectModel, flashcardDeckModel, flashcardModel, taskModel]
            .map((model) => model.countDocuments({ owner: jose.id })));
        const before = await counts();
        expect(before.slice(0, 4).every((n) => n > 0)).toBe(true);
        expect(before[4]).toBe(1);

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);

        expect(await counts()).toEqual(before);
        const template = await taskShareModel.findOne({ shareTag: taskMessage.task.shareTag }).lean();
        expect(template.createdBy).toBeNull();
        expect((await ana.post('/api/tasks/import').send({ shareTag: taskMessage.task.shareTag })).body.success).toBe(true);
    });
});

describe('timetables', () => {
    test('15. her shared personal timetable is deleted and the people on it are told', async () => {
        const maria = await signUp('maria', 'Maria');
        const jose = await signUp('jose', 'Jose');
        const hers = await timetableFor(maria, { title: 'Thesis lab', collaborators: [{ user: jose.id, role: 'editor' }] });
        const josesMain = await timetableFor(jose, { title: 'Jose week', isMain: true });
        await classChoiceModel.create({ schedule: hers._id, user: jose.id });
        const mainBefore = await lean(scheduleModel, josesMain._id);

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);

        expect(await scheduleModel.exists({ _id: hers._id })).toBeNull();
        const notices = await notificationModel.find({ recipient: jose.id, type: 'schedule_change' }).lean();
        expect(notices).toHaveLength(1);
        expect(notices[0].sender).toBeNull();
        expect(notices[0].message).toBe('"Thesis lab" was deleted because its owner deleted their account. Any copy you made is still yours.');
        expect(await lean(scheduleModel, josesMain._id)).toEqual(mainBefore);
        expect(await classChoiceModel.countDocuments({ schedule: hers._id })).toBe(0);
    });

    test("16. on Jose's timetable her entry and her name in the activity go", async () => {
        const jose = await signUp('jose', 'Jose');
        const maria = await signUp('maria', 'Maria');
        const ana = await signUp('ana', 'Ana');
        const joses = await timetableFor(jose, {
            title: 'BSIT 3-1',
            collaborators: [{ user: maria.id, role: 'editor' }, { user: ana.id, role: 'viewer' }],
            activity: [
                { user: maria.id, userName: 'Maria', summary: 'Added Web Systems' },
                { user: jose.id, userName: 'Jose', summary: 'Moved Networking' },
                { user: maria.id, userName: 'Maria', summary: 'Removed Database' },
            ],
        });
        const before = await lean(scheduleModel, joses._id);

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);

        const after = await lean(scheduleModel, joses._id);
        expect(after.collaborators).toEqual([before.collaborators[1]]);
        expect(after.activity).toEqual([
            { ...before.activity[0], user: null, userName: '' },
            before.activity[1],
            { ...before.activity[2], user: null, userName: '' },
        ]);
        const rest = ({ collaborators, activity, updatedAt, ...others }) => others;
        expect(rest(after)).toEqual(rest(before));
    });

    test('17. a proposal she decided keeps its status without her', async () => {
        const jose = await signUp('jose', 'Jose');
        const maria = await signUp('maria', 'Maria');
        const ana = await signUp('ana', 'Ana');
        const joses = await timetableFor(jose, { collaborators: [{ user: maria.id, role: 'editor' }, { user: ana.id, role: 'viewer' }] });
        const proposal = await classProposalModel.create({
            schedule: joses._id, entry: new mongoose.Types.ObjectId(), title: 'Web Systems', proposer: ana.id,
            fields: { startTime: '09:00' }, base: { startTime: '08:00' }, status: 'approved', decidedBy: maria.id, decidedAt: new Date(),
        });

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);

        const after = await lean(classProposalModel, proposal._id);
        expect(after.status).toBe('approved');
        expect(after.decidedBy).toBeNull();
    });
});

describe('retries', () => {
    test('18. a run that stopped half way is finished by the next one', async () => {
        const maria = await signUp('maria', 'Maria');
        const jose = await signUp('jose', 'Jose');
        const ana = await signUp('ana', 'Ana');
        const group = await makeGroup(maria, [jose, ana]);
        await makeGroupTimetable(maria, group);
        await taskModel.create({ owner: maria.id, title: 'Problem set', dueDate: new Date('2030-01-15') });
        await timetableFor(maria, { collaborators: [{ user: jose.id, role: 'viewer' }] });
        const josesTasks = await taskModel.create({ owner: jose.id, title: 'His own', dueDate: new Date('2030-01-15') });

        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(userModel, 'deleteOne').mockRejectedValueOnce(new Error('connection lost'));
        const failed = await removeAccount(maria, { password: PASSWORD });
        expect(failed.status).toBe(500);
        expect(failed.body.message).toBe("We couldn't finish deleting your account. Try again.");
        expect(failed.headers['set-cookie']).toBeUndefined();
        expect(await userModel.exists({ _id: maria.id })).not.toBeNull();

        const joseNotices = await notificationModel.countDocuments({ recipient: jose.id });
        const groupAfterFirst = await lean(groupModel, group._id);
        expect(String(groupAfterFirst.admin)).toBe(jose.id);

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);
        expect(await leftovers(maria.id)).toEqual([]);
        expect(await userModel.exists({ _id: maria.id })).toBeNull();
        expect(await notificationModel.countDocuments({ recipient: jose.id })).toBe(joseNotices);
        expect(await lean(groupModel, group._id)).toEqual(groupAfterFirst);
        expect(await taskModel.exists({ _id: josesTasks._id })).not.toBeNull();

        // Once more on an account that is already gone: nothing to do, nothing thrown.
        await expect(deleteAccount(maria.id)).resolves.toBeUndefined();
    });

    test('19. the old cookie replayed after deleting is unauthorized and cleared', async () => {
        const maria = await signUp('maria', 'Maria');
        const cookie = cookieOf(maria.id);
        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);
        const users = await userModel.countDocuments();

        const res = await request(app).delete('/api/user/account').set('Cookie', cookie).send({ password: PASSWORD });
        expect(res.body).toEqual({ success: false, message: 'Unauthorized' });
        expect(res.headers['set-cookie'].some((line) => line.startsWith('token=;'))).toBe(true);
        expect(await userModel.countDocuments()).toBe(users);
    });

    test('19b. two requests at once delete the account once', async () => {
        const maria = await signUp('maria', 'Maria');
        const [first, second] = await Promise.all([
            removeAccount(maria, { password: PASSWORD }),
            removeAccount(maria, { password: PASSWORD }),
        ]);
        expect([first.status, second.status].sort()).toEqual([200, 404]);
        expect(await userModel.exists({ _id: maria.id })).toBeNull();
    });
});

describe('admins', () => {
    const ONLY_ADMIN = "You're the only admin. Make someone else an admin first.";
    const OWNER_EMAIL = 'owner@student.fatima.edu.ph';
    const verify = (agent, fields = {}) => userModel.updateOne({ _id: agent.id }, { isAccountVerified: true, ...fields });
    const signUpAdmin = async (handle) => {
        const agent = await signUp(handle, handle);
        await verify(agent, { isAdmin: true });
        return agent;
    };

    beforeEach(() => vi.stubEnv('ADMIN_EMAILS', OWNER_EMAIL));
    afterEach(() => vi.unstubAllEnvs());

    test('20. the only admin, a granted one, is refused and keeps the account', async () => {
        const maria = await signUpAdmin('maria');

        const res = await removeAccount(maria, { password: PASSWORD });
        expect(res.status).toBe(409);
        expect(res.body).toEqual({ success: false, message: ONLY_ADMIN });
        expect(await userModel.exists({ _id: maria.id })).toBeTruthy();
    });

    test('20b. an ADMIN_EMAILS email with no verified account does not count as another admin', async () => {
        const maria = await signUpAdmin('maria');
        const owner = await signUp('owner', 'Owner');
        await userModel.updateOne({ _id: owner.id }, { isAccountVerified: false });

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(409);
    });

    test('21. a granted admin can go while another granted admin stays', async () => {
        const maria = await signUpAdmin('maria');
        await signUpAdmin('jose');

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);
        expect(await userModel.exists({ _id: maria.id })).toBeNull();
    });

    test('21b. a granted admin can go while a verified ADMIN_EMAILS admin stays', async () => {
        const maria = await signUpAdmin('maria');
        await verify(await signUp('owner', 'Owner'));

        expect((await removeAccount(maria, { password: PASSWORD })).status).toBe(200);
    });

    test('21c. an ADMIN_EMAILS admin can always delete their account', async () => {
        const owner = await signUp('owner', 'Owner');
        await verify(owner);

        expect((await removeAccount(owner, { password: PASSWORD })).status).toBe(200);
    });

    test('22. the last two granted admins deleting at once: one goes, one stays', async () => {
        const maria = await signUpAdmin('maria');
        const jose = await signUpAdmin('jose');

        const results = await Promise.all([
            removeAccount(maria, { password: PASSWORD }),
            removeAccount(jose, { password: PASSWORD }),
        ]);
        expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
        expect(await userModel.countDocuments({ isAdmin: true })).toBe(1);
    });
});
