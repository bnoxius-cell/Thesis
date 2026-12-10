import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../app.js';
import userModel from '../models/userModel.js';
import taskModel from '../models/taskModel.js';
import activityStatModel from '../models/activityStatModel.js';
import workloadSnapshotModel from '../models/workloadSnapshotModel.js';
import faceReadingModel from '../models/faceReadingModel.js';
import { FACE_MODEL_VERSIONS } from '../utils/faceCheck.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { adminEmails, isAdminUser } from '../utils/adminAccess.js';
import { checkinTrend, effectivenessOf, EFFECT_MIN_DAYS, MIN_GROUP, USAGE_SOURCES } from '../utils/adminStats.js';
import { RULES } from '../utils/progress.js';
import { manilaDay, manilaStart, manilaWeek } from '../utils/activity.js';
import { addDaysIso } from '../utils/weekOverview.js';
import { verifyGoogleIdToken } from '../utils/googleAuth.js';

vi.mock('../utils/emailService.js', () => ({
    sendWelcomeEmail: vi.fn().mockResolvedValue(undefined),
    sendVerifyEmailOtp: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetSuccessEmail: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../utils/googleAuth.js', () => ({ verifyGoogleIdToken: vi.fn() }));

const googleTicket = (email) => ({
    getPayload: () => ({ name: 'Google Student', sub: `google-${email}`, picture: '', email_verified: true, email }),
});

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
// Seven days back is always inside last week, which is finished.
const LAST_WEEK = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
const checkIn = (Model, user, score, createdAt = new Date()) => Model.create({ user: user._id, score, responses: [1, 1, 1, 1, 1], createdAt });
const MONTHS_AGO = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
const TEN_DAYS_AGO = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
const snapshot = (user, loadScore, date = new Date()) => workloadSnapshotModel.create({ user: user._id, day: manilaDay(date), score: loadScore, loadScore });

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

    test('an unverified account with a listed email is turned away', async () => {
        const res = await getOverview(await makeUser({ email: 'owner@x.com', isAccountVerified: false }));
        expect(res.body).toEqual({ success: false, code: 'unverified', message: 'Please verify your email first.' });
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
            snapshot(student, 60 + i, LAST_WEEK),
            snapshot(student, 40 + i),
            checkIn(PSSResponse, student, 20 + i, MONTHS_AGO),
            snapshot(student, 70 + i, MONTHS_AGO),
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

    test('shows a finished week\'s average to one decimal from MIN_GROUP people, each person counted once', async () => {
        const admin = await makeAdmin();
        const [one, two, three] = await Promise.all([makeUser(), makeUser(), makeUser()]);
        await Promise.all([
            checkIn(PSSResponse, one, 10, LAST_WEEK), checkIn(PSSResponse, one, 12, LAST_WEEK),
            checkIn(PSSResponse, two, 11, LAST_WEEK), checkIn(PSSResponse, three, 13, LAST_WEEK),
        ]);

        // Per person: 11, 11, 13. Their average is 11.67, not the 11.5 of the four answers.
        expect((await getOverview(admin)).body.weekly.at(-2).pss).toEqual({ count: 4, people: 3, average: 11.7 });
    });

    test('never shows an average for the week in progress, however many people check in', async () => {
        const admin = await makeAdmin();
        const students = await Promise.all([makeUser(), makeUser(), makeUser(), makeUser()]);
        await Promise.all(students.slice(0, 3).map((student, i) => checkIn(PSSResponse, student, 10 + i)));
        expect((await getOverview(admin)).body.weekly.at(-1).pss).toEqual({ count: 3, people: 3, average: null });

        await checkIn(PSSResponse, students[3], 30);
        expect((await getOverview(admin)).body.weekly.at(-1).pss).toEqual({ count: 4, people: 4, average: null });
    });

    test('unverified accounts can\'t pad a group up to MIN_GROUP', async () => {
        const admin = await makeAdmin();
        const student = await makeUser();
        const unverified = await Promise.all([makeUser({ isAccountVerified: false }), makeUser({ isAccountVerified: false })]);
        await Promise.all([student, ...unverified].map((user) => checkIn(PSSResponse, user, 20, LAST_WEEK)));

        expect((await getOverview(admin)).body.weekly.at(-2).pss).toEqual({ count: 1, people: 1, average: null });
    });

    test('admins can\'t pad a group up to MIN_GROUP', async () => {
        const admin = await makeAdmin();
        const students = await Promise.all([makeUser(), makeUser()]);
        await Promise.all([admin, ...students].map((user) => checkIn(PSSResponse, user, 20, LAST_WEEK)));

        expect((await getOverview(admin)).body.weekly.at(-2).pss).toEqual({ count: 2, people: 2, average: null });
    });

    test('unverified accounts count only as sign-ups, never in usage or check-ins', async () => {
        const admin = await makeAdmin();
        const student = await makeUser();
        const unverified = await makeUser({ isAccountVerified: false });
        await Promise.all([student, unverified].flatMap((user) => [
            checkIn(WHOResponse, user, 60),
            taskModel.create({ title: 'Lab', dueDate: new Date(), owner: user._id }),
        ]));

        const { totals, weekly } = (await getOverview(admin)).body;
        expect(totals).toMatchObject({ people: 2, verified: 1, signUpsThisWeek: 1, checkinsThisWeek: 1 });
        expect(weekly.at(-1).usage.tasks).toBe(1);
    });

    test('sends the usage labels, one per usage key', async () => {
        const { usageLabels, weekly } = (await getOverview(await makeAdmin())).body;
        expect(Object.keys(usageLabels)).toEqual(Object.keys(weekly.at(-1).usage));
        expect(usageLabels.tasks).toBe('Tasks added');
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
        expect(weekly.at(-1).pss).toEqual({ count: 3, people: 3, average: null });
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

    test('face checks are a weekly count only, without admins or unverified accounts', async () => {
        const admin = await makeAdmin();
        const students = await Promise.all([makeUser(), makeUser(), makeUser({ isAccountVerified: false })]);
        const reading = { tension: 63, blinkPerMin: 21, quality: 0.9, modelVersion: FACE_MODEL_VERSIONS[0] };
        await Promise.all([admin, ...students].map((user) => faceReadingModel.create({ user: user._id, ...reading })));

        const res = await getOverview(admin);
        expect(res.body.usageLabels.faceChecks).toBe('Face checks done');
        expect(res.body.weekly.at(-1).usage.faceChecks).toBe(2);
        const text = JSON.stringify(res.body);
        expect(text).not.toContain('tension');
        students.forEach((student) => expect(text).not.toContain(String(student._id)));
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

describe('workload and effectiveness', () => {
    test('a finished week shows the average workload from MIN_GROUP people, each person counted once', async () => {
        const admin = await makeAdmin();
        const [one, two, three] = await Promise.all([makeUser(), makeUser(), makeUser()]);
        // Noon on last week's Monday and Tuesday in Manila.
        const monday = new Date(manilaStart(addDaysIso(manilaWeek(), -7)).getTime() + 12 * 60 * 60 * 1000);
        const tuesday = new Date(monday.getTime() + 24 * 60 * 60 * 1000);
        await Promise.all([snapshot(one, 40, monday), snapshot(one, 60, tuesday), snapshot(two, 70, monday)]);
        const lastWeek = async () => (await getOverview(admin)).body.weekly.at(-2).load;
        expect(await lastWeek()).toEqual({ people: 2, average: null });

        await snapshot(three, 30, tuesday);
        // Per person: 50, 70 and 30.
        expect(await lastWeek()).toEqual({ people: 3, average: 50 });
    });

    test('the week in progress never shows an average workload', async () => {
        const admin = await makeAdmin();
        const students = await Promise.all([makeUser(), makeUser(), makeUser()]);
        await Promise.all(students.map((student, i) => snapshot(student, 50 + i)));
        expect((await getOverview(admin)).body.weekly.at(-1).load).toEqual({ people: 3, average: null });
    });

    test('admins and unverified accounts are left out of the workload', async () => {
        const admin = await makeAdmin();
        const [student, unverified] = await Promise.all([makeUser(), makeUser({ isAccountVerified: false })]);
        await Promise.all([admin, student, unverified].map((user) => snapshot(user, 50, LAST_WEEK)));
        expect((await getOverview(admin)).body.weekly.at(-2).load).toEqual({ people: 1, average: null });
    });

    test('effectiveness sends only n below MIN_GROUP people', async () => {
        const admin = await makeAdmin();
        const [one, two] = await Promise.all([makeUser(), makeUser()]);
        await Promise.all([one, two].flatMap((student) => [checkIn(PSSResponse, student, 25, MONTHS_AGO), checkIn(PSSResponse, student, 15, LAST_WEEK)]));

        const { effectiveness } = (await getOverview(admin)).body;
        expect(effectiveness.pss).toEqual({ n: 2, meanChange: null, better: null, same: null, worse: null });
        expect(effectiveness.who).toEqual({ n: 0, meanChange: null, better: null, same: null, worse: null });
    });

    test('effectiveness compares each person\'s first and latest result from MIN_GROUP people', async () => {
        const admin = await makeAdmin();
        const [one, two, three, recent, padded] = await Promise.all([makeUser(), makeUser(), makeUser(), makeUser(), makeUser({ isAccountVerified: false })]);
        await Promise.all([
            // 25 to 20 to 15: first vs latest is -10, better.
            checkIn(PSSResponse, one, 25, MONTHS_AGO), checkIn(PSSResponse, one, 20, TEN_DAYS_AGO), checkIn(PSSResponse, one, 15, LAST_WEEK),
            // +2, the same.
            checkIn(PSSResponse, two, 18, MONTHS_AGO), checkIn(PSSResponse, two, 20, LAST_WEEK),
            // +3, worse.
            checkIn(PSSResponse, three, 10, MONTHS_AGO), checkIn(PSSResponse, three, 13, LAST_WEEK),
            // Under 14 days apart and unverified: not counted.
            checkIn(PSSResponse, recent, 30, TEN_DAYS_AGO), checkIn(PSSResponse, recent, 5, LAST_WEEK),
            checkIn(PSSResponse, padded, 30, MONTHS_AGO), checkIn(PSSResponse, padded, 5, LAST_WEEK),
            checkIn(PSSResponse, admin, 30, MONTHS_AGO), checkIn(PSSResponse, admin, 5, LAST_WEEK),
            ...[one, two, three].flatMap((student, i) => [snapshot(student, 60, MONTHS_AGO), snapshot(student, 60 - 10 * i, LAST_WEEK)]),
        ]);

        const { effectiveness } = (await getOverview(admin)).body;
        expect(effectiveness.pss).toEqual({ n: 3, meanChange: -1.7, better: 1, same: 1, worse: 1 });
        expect(effectiveness.load).toEqual({ n: 3, meanChange: -10, better: 2, same: 1, worse: 0 });
    });

    test('results from the week in progress leave effectiveness unchanged', async () => {
        const admin = await makeAdmin();
        const students = await Promise.all([makeUser(), makeUser(), makeUser()]);
        await Promise.all(students.flatMap((student) => [
            checkIn(PSSResponse, student, 25, MONTHS_AGO), checkIn(PSSResponse, student, 20, LAST_WEEK),
            snapshot(student, 70, MONTHS_AGO), snapshot(student, 50, LAST_WEEK),
        ]));
        const before = (await getOverview(admin)).body.effectiveness;
        expect(before.pss).toEqual({ n: 3, meanChange: -5, better: 3, same: 0, worse: 0 });

        await Promise.all([checkIn(PSSResponse, students[0], 40), snapshot(students[0], 100)]);
        expect((await getOverview(admin)).body.effectiveness).toEqual(before);
    });

    test('effectivenessOf only counts results EFFECT_MIN_DAYS or more apart', () => {
        const person = (first, latest, days) => ({ first, latest, firstAt: '2026-11-01', latestAt: new Date(Date.UTC(2026, 10, 1 + days)) });
        expect(EFFECT_MIN_DAYS).toBe(14);
        const people = [person(50, 60, 14), person(50, 60, 14), person(50, 40, 14), person(50, 90, 13)];
        expect(effectivenessOf(people, RULES.who)).toEqual({ n: 3, meanChange: 3.3, better: 2, same: 0, worse: 1 });
        expect(effectivenessOf(people.slice(2), RULES.who)).toEqual({ n: 1, meanChange: null, better: null, same: null, worse: null });
    });
});

describe('activity heatmap', () => {
    // An hour of last week's Monday, Manila time (Monday is row 0).
    const lastMonday = (hour) => new Date(manilaStart(addDaysIso(manilaWeek(), -7)).getTime() + hour * 60 * 60 * 1000);
    const heatmapOf = async (admin) => (await getOverview(admin)).body.heatmap;

    test('counts different people per weekday and part of the day, finished weeks only', async () => {
        const admin = await makeAdmin();
        const students = await Promise.all([makeUser(), makeUser(), makeUser()]);
        await Promise.all([
            // Three people on Monday morning; one of them twice, in two places, still counts once.
            ...students.map((student) => checkIn(PSSResponse, student, 20, lastMonday(9))),
            taskModel.create({ title: 'Lab', dueDate: new Date(), owner: students[0]._id, createdAt: lastMonday(10) }),
            // 2am in Manila is Sunday 18:00 UTC: Monday night.
            ...students.map((student) => checkIn(WHOResponse, student, 60, lastMonday(2))),
            // The week in progress is left out.
            ...students.map((student) => checkIn(WHOResponse, student, 60)),
        ]);

        const heatmap = await heatmapOf(admin);
        expect(heatmap.weeks).toBe(11);
        expect(heatmap.people).toHaveLength(7);
        expect(heatmap.people[0]).toEqual([3, 0, 0, 3]);
        expect(heatmap.people.flat().reduce((sum, count) => sum + count, 0)).toBe(6);
    });

    test('hides a cell under MIN_GROUP people, without admins or unverified accounts', async () => {
        const admin = await makeAdmin();
        const [one, two, unverified] = await Promise.all([makeUser(), makeUser(), makeUser({ isAccountVerified: false })]);
        await Promise.all([admin, one, two, unverified].map((user) => checkIn(PSSResponse, user, 20, lastMonday(14))));

        expect((await heatmapOf(admin)).people[0]).toEqual([0, null, 0, 0]);
    });

    test('a finished task counts when it was finished', async () => {
        const admin = await makeAdmin();
        const students = await Promise.all([makeUser(), makeUser(), makeUser()]);
        await Promise.all(students.map(async (student) => {
            const task = await taskModel.create({ title: 'Essay', dueDate: new Date(), owner: student._id });
            await taskModel.collection.updateOne({ _id: task._id }, { $set: { createdAt: new Date(), completedAt: lastMonday(19) } });
        }));

        expect((await heatmapOf(admin)).people[0]).toEqual([0, 0, 3, 0]);
    });
});

describe('admin CSV', () => {
    const getCsv = (user, query = '') => {
        const req = request(app).get(`/api/admin/overview/csv${query}`);
        return user ? req.set('Cookie', cookieOf(user)) : req;
    };

    test('only admins get it: 404 for a student, nothing signed out, 400 for a bad range', async () => {
        expect((await getCsv(await makeUser())).status).toBe(404);
        expect((await getCsv(null)).body.success).toBe(false);
        expect((await getCsv(await makeAdmin(), '?range=bogus')).status).toBe(400);
    });

    test('is a file of the weekly rows, never cached', async () => {
        const res = await getCsv(await makeAdmin(), '?range=26w');
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toMatch(/^text\/csv/);
        expect(res.headers['content-disposition']).toMatch(/^attachment; filename="stresscare-weekly-26w-\d{4}-\d{2}-\d{2}\.csv"$/);
        expect(res.headers['cache-control']).toBe('no-store');
        const lines = res.text.trimEnd().split('\r\n');
        expect(lines).toHaveLength(27);
        expect(lines[0]).toMatch(/^Week of \(Monday\),Sign-ups,Active people,PSS-10 check-ins,/);
        expect(lines[0]).toContain('Tasks added');
        expect(lines.at(-1).startsWith(`${manilaWeek()},`)).toBe(true);
    });

    test('keeps the same suppression as the overview and never holds an id, a name or an email', async () => {
        const admin = await makeAdmin();
        const students = await Promise.all([makeUser(), makeUser(), makeUser(), makeUser()]);
        // Last week: three people (average shown). This week: average never shown.
        await Promise.all([
            ...students.slice(0, 3).map((student, i) => checkIn(PSSResponse, student, 10 + i, LAST_WEEK)),
            ...students.slice(0, 2).map((student) => checkIn(WHOResponse, student, 60, LAST_WEEK)),
            ...students.map((student) => checkIn(PSSResponse, student, 30)),
        ]);

        const { text } = await getCsv(admin);
        const [lastWeek, thisWeek] = text.trimEnd().split('\r\n').slice(-2).map((line) => line.split(','));
        // Week, sign-ups, active, then PSS count, people, average, then WHO-5 count, people, average.
        expect(lastWeek.slice(3, 9)).toEqual(['3', '3', '11', '2', '2', '']);
        expect(thisWeek.slice(3, 6)).toEqual(['4', '4', '']);
        for (const user of [admin, ...students]) {
            expect(text).not.toContain(String(user._id));
            expect(text).not.toContain(user.email);
            expect(text).not.toContain(user.name);
        }
    });
});

describe('counting visits and sign-ins', () => {
    const today = () => activityStatModel.findOne({ period: 'day', key: manilaDay() }).lean();
    const withPassword = async (overrides) => makeUser({ password: await bcrypt.hash('Password123', 4), passwordSet: true, ...overrides });
    const logIn = (email, password = 'Password123') => request(app).post('/api/auth/login').send({ email, password });

    test('a wrong password or an unverified account adds no sign-in', async () => {
        await withPassword({ email: 'student@x.com' });
        await withPassword({ email: 'pending@x.com', isAccountVerified: false });

        expect((await logIn('student@x.com', 'WrongPass1')).body.success).toBe(false);
        expect((await logIn('pending@x.com')).body.needsVerification).toBe(true);
        expect(await today()).toBeNull();
    });

    test('Google sign-in counts a student but not an admin', async () => {
        await makeAdmin();
        verifyGoogleIdToken.mockResolvedValueOnce(googleTicket('owner@x.com'));
        await request(app).post('/api/auth/google').send({ token: 'admin-token' });
        expect(await today()).toBeNull();

        verifyGoogleIdToken.mockResolvedValueOnce(googleTicket('new.student@x.com'));
        const signUp = { token: 'student-token', acceptedTerms: true, acceptedPledge: true };
        expect((await request(app).post('/api/auth/google').send(signUp)).body.success).toBe(true);
        expect((await today()).signIns).toBe(1);
    });

    test('an unverified account opening the app is not counted', async () => {
        const pending = await makeUser({ isAccountVerified: false });
        expect((await request(app).get('/api/user/data').set('Cookie', cookieOf(pending))).body.success).toBe(true);
        expect(await activityStatModel.countDocuments()).toBe(0);
        expect((await userModel.findById(pending._id).lean()).lastActiveDay).toBeNull();
    });

    test('/api/user/data still loads when the counter can\'t be written', async () => {
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(activityStatModel, 'updateOne').mockRejectedValue(new Error('db down'));

        const res = await request(app).get('/api/user/data').set('Cookie', cookieOf(await makeUser()));
        expect(res.body.success).toBe(true);
        expect(logged).toHaveBeenCalled();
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
