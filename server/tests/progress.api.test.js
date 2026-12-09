import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../app.js';
import userModel from '../models/userModel.js';
import taskModel from '../models/taskModel.js';
import workloadSnapshotModel from '../models/workloadSnapshotModel.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
import { manilaDay, manilaWeek } from '../utils/activity.js';
import { daysBetween } from '../utils/progress.js';
import { addDaysIso } from '../utils/weekOverview.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';

beforeAll(connectTestDB);
beforeEach(clearTestDB);
afterEach(() => vi.useRealTimers());
afterAll(closeTestDB);

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY_MS);

let seq = 0;
const makeUser = () => {
    seq += 1;
    return userModel.create({ name: `Student ${seq}`, email: `student${seq}@x.com`, isAccountVerified: true });
};
const cookieOf = (user) => `token=${jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET)}`;
const putWorkload = (user, body) => request(app).put('/api/progress/workload').set('Cookie', cookieOf(user)).send(body);
const getProgress = (user, query = '') => request(app).get(`/api/progress${query}`).set('Cookie', cookieOf(user));
const checkIn = (Model, user, score, createdAt) => Model.create({ user: user._id, score, responses: [1, 1, 1, 1, 1], createdAt });

// Only Date is faked, so the database driver's timers keep running.
const atTime = (iso) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(iso));
};

describe('PUT /api/progress/workload', () => {
    test('signed out saves nothing', async () => {
        const res = await request(app).put('/api/progress/workload').send({ score: 50, loadScore: 40 });
        expect(res.body.success).toBe(false);
        expect(await workloadSnapshotModel.countDocuments()).toBe(0);
    });

    test.each([
        ['a fraction', { score: 51.5, loadScore: 40 }],
        ['over 100', { score: 101, loadScore: 40 }],
        ['below 0', { score: 50, loadScore: -1 }],
        ['a missing loadScore', { score: 50 }],
        ['a string', { score: '50', loadScore: 40 }],
    ])('refuses %s', async (_, body) => {
        const res = await putWorkload(await makeUser(), body);
        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(await workloadSnapshotModel.countDocuments()).toBe(0);
    });

    test('a deleted account still signed in gets a 404 and saves nothing', async () => {
        const gone = await makeUser();
        await userModel.deleteOne({ _id: gone._id });

        const res = await putWorkload(gone, { score: 50, loadScore: 40 });
        expect(res.status).toBe(404);
        expect(res.body.success).toBe(false);
        expect(await workloadSnapshotModel.countDocuments()).toBe(0);
    });

    test('accepts 0 and 100', async () => {
        expect((await putWorkload(await makeUser(), { score: 100, loadScore: 0 })).status).toBe(200);
    });

    test('two sends the same Manila day keep one row with the latest values', async () => {
        const student = await makeUser();
        await putWorkload(student, { score: 70, loadScore: 60 });
        const res = await putWorkload(student, { score: 55, loadScore: 45 });

        expect(res.body).toEqual({ success: true, day: manilaDay(), score: 55, loadScore: 45 });
        const rows = await workloadSnapshotModel.find({ user: student._id }).lean();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ day: manilaDay(), score: 55, loadScore: 45 });
    });

    test('23:30 and 00:30 in Manila are two days', async () => {
        const student = await makeUser();
        atTime('2026-12-09T23:30:00+08:00');
        await putWorkload(student, { score: 70, loadScore: 60 });
        atTime('2026-12-10T00:30:00+08:00');
        await putWorkload(student, { score: 50, loadScore: 40 });

        const days = (await workloadSnapshotModel.find({ user: student._id }).sort({ day: 1 }).lean()).map(({ day }) => day);
        expect(days).toEqual(['2026-12-09', '2026-12-10']);
    });
});

describe('GET /api/progress', () => {
    test('signed out gets no data', async () => {
        const res = await request(app).get('/api/progress');
        expect(res.body.success).toBe(false);
        expect(res.body).not.toHaveProperty('buckets');
    });

    test('a bad range is refused', async () => {
        const student = await makeUser();
        expect((await getProgress(student, '?range=bogus')).status).toBe(400);
        expect((await getProgress(student, '?range=7d&range=30d')).body).toEqual({ success: false, message: 'Pick a range.' });
    });

    test('defaults to 30 days by week; 7 days is one bucket per day', async () => {
        const student = await makeUser();
        const month = (await getProgress(student)).body;
        expect(month).toMatchObject({ success: true, range: '30d', unit: 'week' });
        // The Monday weeks from the one holding the day 29 days back to this one.
        const weeks = (daysBetween(manilaWeek(daysAgo(29)), manilaWeek()) / 7) + 1;
        expect(month.buckets).toHaveLength(weeks);
        expect(month.buckets[0].start).toBe(manilaWeek(daysAgo(29)));
        expect(month.buckets.at(-1).start).toBe(manilaWeek());

        const week = (await getProgress(student, '?range=7d')).body;
        expect(week.unit).toBe('day');
        expect(week.buckets.map(({ start }) => start)).toEqual(Array.from({ length: 7 }, (_, i) => addDaysIso(manilaDay(), i - 6)));
    });

    test('a brand new student gets empty buckets and no comparisons', async () => {
        const body = (await getProgress(await makeUser())).body;
        expect(body.compare).toEqual({ pss: null, who: null, load: null });
        expect(body.firstDataAt).toBeNull();
        expect(body.buckets.every(({ pss, who, load }) => pss === null && who === null && load === null)).toBe(true);
    });

    test('Bob never sees Alice\'s rows', async () => {
        const [alice, bob] = await Promise.all([makeUser(), makeUser()]);
        await Promise.all([
            checkIn(PSSResponse, alice, 30, daysAgo(20)),
            checkIn(PSSResponse, alice, 10, daysAgo(1)),
            checkIn(WHOResponse, alice, 80, daysAgo(1)),
            putWorkload(alice, { score: 90, loadScore: 88 }),
            taskModel.create({ title: 'Essay', dueDate: new Date(), owner: alice._id, isCompleted: true, completedAt: new Date() }),
        ]);

        const body = (await getProgress(bob, '?range=all')).body;
        expect(body.compare).toEqual({ pss: null, who: null, load: null });
        expect(body.firstDataAt).toBeNull();
        expect(body.buckets.every(({ checkins, tasksDone, loadDays }) => checkins + tasksDone + loadDays === 0)).toBe(true);
        expect(JSON.stringify(body)).not.toContain(String(alice._id));
    });

    test('counts the student\'s own check-ins, workload and finished tasks', async () => {
        const student = await makeUser();
        const old = await taskModel.create({ title: 'Lab', dueDate: new Date(), owner: student._id });
        await taskModel.updateOne({ _id: old._id }, { isCompleted: true, completedAt: new Date() });
        await taskModel.create({ title: 'Open', dueDate: new Date(), owner: student._id });
        await taskModel.create({ title: 'Long ago', dueDate: new Date(), owner: student._id, isCompleted: true, completedAt: daysAgo(60) });
        await checkIn(PSSResponse, student, 24, daysAgo(14));
        await checkIn(PSSResponse, student, 18, new Date());
        await putWorkload(student, { score: 66, loadScore: 52 });

        const body = (await getProgress(student, '?range=7d')).body;
        expect(body.buckets.at(-1)).toMatchObject({ pss: 18, load: 52, loadDays: 1, tasksDone: 1, checkins: 1 });
        expect(body.compare.pss).toMatchObject({ before: { value: 24, fromBeforeRange: true }, after: { value: 18 }, change: -6, direction: 'better' });
        expect(body.compare.load).toMatchObject({ only: { value: 52, at: manilaDay() } });
        expect(body.buckets.reduce((sum, { tasksDone }) => sum + tasksDone, 0)).toBe(1);
    });

    test('all time with 30 weeks of data is by month', async () => {
        const student = await makeUser();
        await checkIn(WHOResponse, student, 40, daysAgo(30 * 7));
        await checkIn(WHOResponse, student, 64, daysAgo(2));

        const body = (await getProgress(student, '?range=all')).body;
        expect(body.unit).toBe('month');
        expect(body.buckets.at(-1).who).toBe(64);
        expect(body.compare.who).toMatchObject({ before: { value: 40 }, after: { value: 64 }, change: 24, direction: 'better' });
    });
});
