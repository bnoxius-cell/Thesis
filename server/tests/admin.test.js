import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../app.js';
import userModel from '../models/userModel.js';
import taskModel from '../models/taskModel.js';
import activityStatModel from '../models/activityStatModel.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { adminEmails, isAdminUser } from '../utils/adminAccess.js';
import { checkinTrend, MIN_GROUP, USAGE_SOURCES } from '../utils/adminStats.js';
import { manilaDay, manilaStart } from '../utils/activity.js';

vi.mock('../utils/emailService.js', () => ({
    sendWelcomeEmail: vi.fn().mockResolvedValue(undefined),
    sendVerifyEmailOtp: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetSuccessEmail: vi.fn().mockResolvedValue(undefined),
}));

beforeAll(connectTestDB);
beforeEach(async () => {
    await clearTestDB();
    vi.stubEnv('ADMIN_EMAILS', ' Owner@X.com , teammate@x.com,,');
});
afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});
afterAll(closeTestDB);

let seq = 0;
const makeUser = (overrides = {}) => {
    seq += 1;
    return userModel.create({ name: `Zephyrine Quill ${seq}`, email: `student${seq}@x.com`, isAccountVerified: true, ...overrides });
};
const makeAdmin = () => makeUser({ name: 'Owner Person', email: 'owner@x.com' });
const cookieOf = (user) => `token=${jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET)}`;

const getOverview = (user, query = '') => {
    const req = request(app).get(`/api/admin/overview${query}`);
    return user ? req.set('Cookie', cookieOf(user)) : req;
};
const checkIn = (Model, user, score, createdAt = new Date()) => Model.create({ user: user._id, score, responses: [1, 1, 1, 1, 1], createdAt });

describe('admin access', () => {
    test('reads the list without regard to spaces, case or empty entries', () => {
        expect(adminEmails()).toEqual(['owner@x.com', 'teammate@x.com']);
        expect(adminEmails({})).toEqual([]);
        expect(isAdminUser({ email: 'OWNER@x.com', isAccountVerified: true })).toBe(true);
        expect(isAdminUser({ email: 'owner@x.com', isAccountVerified: false })).toBe(false);
        expect(isAdminUser(null)).toBe(false);
    });

    test('signed out gets no data', async () => {
        const res = await getOverview(null);
        expect(res.body.success).toBe(false);
        expect(res.body).not.toHaveProperty('totals');
    });

    test('a verified student who is not listed gets a 404', async () => {
        const res = await getOverview(await makeUser());
        expect(res.status).toBe(404);
        expect(res.body).toEqual({ success: false, message: 'Not found.' });
    });

    test('an unverified account with a listed email gets a 404', async () => {
        const res = await getOverview(await makeUser({ email: 'owner@x.com', isAccountVerified: false }));
        expect(res.status).toBe(404);
    });

    test('nobody is an admin when ADMIN_EMAILS is unset or empty', async () => {
        const admin = await makeAdmin();
        vi.stubEnv('ADMIN_EMAILS', '');
        expect((await getOverview(admin)).status).toBe(404);
        delete process.env.ADMIN_EMAILS;
        expect((await getOverview(admin)).status).toBe(404);
    });

    test('a listed, verified account gets the overview, never cached', async () => {
        const res = await getOverview(await makeAdmin());
        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.headers['cache-control']).toBe('no-store');
    });

    test('a bad range is refused', async () => {
        const admin = await makeAdmin();
        expect((await getOverview(admin, '?range=bogus')).body).toEqual({ success: false, message: 'Pick a range.' });
        expect((await getOverview(admin, '?range=bogus')).status).toBe(400);
        expect((await getOverview(admin, '?range=12w&range=26w')).status).toBe(400);
    });

    test('/api/user/data says who is an admin', async () => {
        const admin = await makeAdmin();
        const student = await makeUser();
        expect((await request(app).get('/api/user/data').set('Cookie', cookieOf(admin))).body.userData.isAdmin).toBe(true);
        expect((await request(app).get('/api/user/data').set('Cookie', cookieOf(student))).body.userData.isAdmin).toBe(false);
    });
});

describe('admin overview', () => {
    test('has the right shape: 30 days and one row per week of the range', async () => {
        const admin = await makeAdmin();
        const short = (await getOverview(admin)).body;
        const long = (await getOverview(admin, '?range=26w')).body;

        expect(short.range).toBe('12w');
        expect(short.minGroup).toBe(MIN_GROUP);
        expect(short.daily).toHaveLength(30);
        expect(short.daily.at(-1)).toEqual({ day: manilaDay(), activeUsers: 0, signIns: 0 });
        expect(short.weekly).toHaveLength(12);
        expect(long.weekly).toHaveLength(26);
        expect(short.weekly.at(-1).pss).toEqual({ count: 0, people: 0, average: null });
        expect(Object.keys(short.weekly.at(-1).usage)).toEqual(USAGE_SOURCES.map(({ key }) => key));
    });

    test('never sends an id, a name or an email', async () => {
        const admin = await makeAdmin();
        const students = await Promise.all([makeUser(), makeUser(), makeUser(), makeUser({ isAccountVerified: false })]);
        await Promise.all(students.flatMap((student, i) => [
            checkIn(PSSResponse, student, 10 + i),
            checkIn(WHOResponse, student, 50 + i),
            taskModel.create({ title: 'Essay', dueDate: new Date(), owner: student._id, isCompleted: true, completedAt: new Date() }),
        ]));
        await Promise.all(students.map((student) => request(app).get('/api/user/data').set('Cookie', cookieOf(student))));

        const text = JSON.stringify((await getOverview(admin)).body);
        for (const user of [admin, ...students]) {
            expect(text).not.toContain(String(user._id));
            expect(text).not.toContain(user.email);
            expect(text).not.toContain(user.name);
        }
        expect(text).not.toContain('"_id"');
    });

    test('hides the average below MIN_GROUP people but still shows the counts', async () => {
        const admin = await makeAdmin();
        const [one, two] = await Promise.all([makeUser(), makeUser()]);
        await Promise.all([checkIn(PSSResponse, one, 10), checkIn(PSSResponse, one, 12), checkIn(PSSResponse, two, 11)]);

        expect(MIN_GROUP).toBe(3);
        expect((await getOverview(admin)).body.weekly.at(-1).pss).toEqual({ count: 3, people: 2, average: null });
    });

    test('shows the average to one decimal from MIN_GROUP people, each person counted once', async () => {
        const admin = await makeAdmin();
        const [one, two, three] = await Promise.all([makeUser(), makeUser(), makeUser()]);
        await Promise.all([
            checkIn(PSSResponse, one, 10), checkIn(PSSResponse, one, 12),
            checkIn(PSSResponse, two, 11), checkIn(PSSResponse, three, 13),
        ]);

        // Per person: 11, 11, 13. Their average is 11.67, not the 11.5 of the four answers.
        expect((await getOverview(admin)).body.weekly.at(-1).pss).toEqual({ count: 4, people: 3, average: 11.7 });
    });

    test('leaves admin accounts out of every number', async () => {
        const admin = await makeAdmin();
        const teammate = await makeUser({ email: 'Teammate@X.com' });
        const students = await Promise.all([makeUser(), makeUser(), makeUser()]);
        const everyone = [admin, teammate, ...students];
        await Promise.all(everyone.flatMap((user) => [
            checkIn(PSSResponse, user, 20),
            checkIn(WHOResponse, user, 60),
            taskModel.create({ title: 'Lab', dueDate: new Date(), owner: user._id }),
        ]));
        await Promise.all(everyone.map((user) => request(app).get('/api/user/data').set('Cookie', cookieOf(user))));

        const { totals, weekly } = (await getOverview(admin)).body;
        expect(totals).toEqual({ people: 3, verified: 3, activeToday: 3, activeThisWeek: 3, signUpsThisWeek: 3, checkinsThisWeek: 6 });
        expect(weekly.at(-1).pss).toEqual({ count: 3, people: 3, average: 20 });
        expect(weekly.at(-1).usage).toMatchObject({ tasks: 3, tasksDone: 0 });
    });

    test('counts usage by the week it happened, finished tasks by when they were finished', async () => {
        const admin = await makeAdmin();
        const student = await makeUser();
        const lastMonth = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const old = await taskModel.create({ title: 'Old', dueDate: new Date(), owner: student._id });
        await taskModel.collection.updateOne({ _id: old._id }, { $set: { createdAt: lastMonth, isCompleted: true, completedAt: new Date() } });
        await taskModel.create({ title: 'New', dueDate: new Date(), owner: student._id });

        const { weekly } = (await getOverview(admin)).body;
        expect(weekly.at(-1).usage).toMatchObject({ tasks: 1, tasksDone: 1 });
        expect(weekly.reduce((sum, row) => sum + row.usage.tasks, 0)).toBe(2);
    });

    test('a student opening the app counts as active, and signing in counts a sign-in', async () => {
        const admin = await makeAdmin();
        const password = await bcrypt.hash('Password123', 4);
        await makeUser({ email: 'signin@x.com', password, passwordSet: true });
        await userModel.updateOne({ _id: admin._id }, { password, passwordSet: true });

        await request(app).post('/api/auth/login').send({ email: 'signin@x.com', password: 'Password123' });
        await request(app).post('/api/auth/login').send({ email: 'owner@x.com', password: 'Password123' });
        const student = await userModel.findOne({ email: 'signin@x.com' });
        await request(app).get('/api/user/data').set('Cookie', cookieOf(student));
        await request(app).get('/api/user/data').set('Cookie', cookieOf(student));

        const { totals, daily } = (await getOverview(admin)).body;
        expect(daily.at(-1)).toMatchObject({ activeUsers: 1, signIns: 1 });
        expect(totals).toMatchObject({ activeToday: 1, activeThisWeek: 1 });
        expect(await activityStatModel.countDocuments()).toBe(2);
    });
});

describe('checkinTrend weeks', () => {
    test('a Sunday 17:00 UTC check-in lands in the Manila week that starts the next day', async () => {
        const [one, two, three] = await Promise.all([makeUser(), makeUser(), makeUser()]);
        const sundayEveningUtc = new Date('2026-12-13T17:00:00Z');
        await Promise.all([
            checkIn(PSSResponse, one, 10, sundayEveningUtc),
            checkIn(PSSResponse, two, 20, new Date('2026-12-13T15:59:00Z')),
            checkIn(PSSResponse, three, 30, new Date('2026-12-14T08:00:00Z')),
        ]);

        const weeks = await checkinTrend(PSSResponse, { since: manilaStart('2026-12-07'), excludeIds: [] });
        expect(weeks.get('2026-12-07')).toEqual({ count: 1, people: 1, average: null });
        expect(weeks.get('2026-12-14')).toEqual({ count: 2, people: 2, average: null });
    });
});
