import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import userModel from '../models/userModel.js';
import activityStatModel from '../models/activityStatModel.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { manilaDay, manilaWeek, manilaStart, markActive, countSignIn } from '../utils/activity.js';

beforeAll(connectTestDB);
beforeEach(clearTestDB);
afterEach(() => vi.restoreAllMocks());
afterAll(closeTestDB);

const makeUser = (email) => userModel.create({ name: 'Student', email, isAccountVerified: true });
const stat = (period, key) => activityStatModel.findOne({ period, key }).lean();

// Wednesday 2026-12-09, 10:00 in Manila.
const WEDNESDAY = new Date('2026-12-09T02:00:00Z');
const THURSDAY = new Date('2026-12-10T02:00:00Z');

describe('Manila days and weeks', () => {
    test('a day is the Manila calendar day, not the UTC one', () => {
        expect(manilaDay(new Date('2026-12-09T15:59:59Z'))).toBe('2026-12-09');
        expect(manilaDay(new Date('2026-12-09T16:00:00Z'))).toBe('2026-12-10');
    });

    test('a week is named by its Monday', () => {
        expect(manilaWeek(WEDNESDAY)).toBe('2026-12-07');
        expect(manilaWeek(new Date('2026-12-07T00:00:00+08:00'))).toBe('2026-12-07');
        expect(manilaWeek(new Date('2026-12-13T23:59:59+08:00'))).toBe('2026-12-07');
    });

    test('Sunday 17:00 UTC is already Monday in Manila, so it starts the next week', () => {
        const sundayEveningUtc = new Date('2026-12-13T17:00:00Z');
        expect(sundayEveningUtc.getUTCDay()).toBe(0);
        expect(manilaWeek(sundayEveningUtc)).toBe('2026-12-14');
    });

    test('a week crosses a month and a year end', () => {
        expect(manilaWeek(new Date('2027-01-01T12:00:00+08:00'))).toBe('2026-12-28');
    });

    test('manilaStart is midnight in Manila', () => {
        expect(manilaStart('2026-12-07').toISOString()).toBe('2026-12-06T16:00:00.000Z');
    });
});

describe('markActive', () => {
    test('counts a person once a day, however often they open the app', async () => {
        const user = await makeUser('a@x.com');
        await markActive(user._id, WEDNESDAY);
        await markActive(user._id, WEDNESDAY);

        expect((await stat('day', '2026-12-09')).activeUsers).toBe(1);
        expect((await stat('week', '2026-12-07')).activeUsers).toBe(1);
        expect(await userModel.findById(user._id).lean()).toMatchObject({ lastActiveDay: '2026-12-09', lastActiveWeek: '2026-12-07' });
    });

    test('two tabs at the same moment still count once', async () => {
        const user = await makeUser('a@x.com');
        await Promise.all([markActive(user._id, WEDNESDAY), markActive(user._id, WEDNESDAY), markActive(user._id, WEDNESDAY)]);

        expect((await stat('day', '2026-12-09')).activeUsers).toBe(1);
        expect((await stat('week', '2026-12-07')).activeUsers).toBe(1);
    });

    test('two people at the same moment count twice', async () => {
        const [one, two] = await Promise.all([makeUser('a@x.com'), makeUser('b@x.com')]);
        await Promise.all([markActive(one._id, WEDNESDAY), markActive(two._id, WEDNESDAY)]);

        expect((await stat('day', '2026-12-09')).activeUsers).toBe(2);
        expect((await stat('week', '2026-12-07')).activeUsers).toBe(2);
        expect(await activityStatModel.countDocuments()).toBe(2);
    });

    test('the next day adds a day row and leaves the week alone for a repeat visitor', async () => {
        const user = await makeUser('a@x.com');
        await markActive(user._id, WEDNESDAY);
        await markActive(user._id, THURSDAY);

        expect((await stat('day', '2026-12-09')).activeUsers).toBe(1);
        expect((await stat('day', '2026-12-10')).activeUsers).toBe(1);
        expect((await stat('week', '2026-12-07')).activeUsers).toBe(1);
    });

    test('a new week counts the person again', async () => {
        const user = await makeUser('a@x.com');
        await markActive(user._id, WEDNESDAY);
        await markActive(user._id, new Date('2026-12-13T17:00:00Z'));

        expect((await stat('week', '2026-12-07')).activeUsers).toBe(1);
        expect((await stat('week', '2026-12-14')).activeUsers).toBe(1);
    });

    test('keeps no user id in the counters and leaves updatedAt alone', async () => {
        const user = await makeUser('a@x.com');
        const lastEdit = new Date('2026-01-01T00:00:00Z');
        await userModel.collection.updateOne({ _id: user._id }, { $set: { updatedAt: lastEdit } });
        await markActive(user._id, WEDNESDAY);

        const rows = await activityStatModel.find().lean();
        expect(JSON.stringify(rows)).not.toContain(String(user._id));
        expect(await userModel.findById(user._id).lean()).toMatchObject({ lastActiveDay: '2026-12-09', updatedAt: lastEdit });
    });

    test('a failed day count still counts the week', async () => {
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        const realUpdateOne = activityStatModel.updateOne.bind(activityStatModel);
        vi.spyOn(activityStatModel, 'updateOne').mockImplementation((filter, ...rest) => (
            filter.period === 'day' ? Promise.reject(new Error('db down')) : realUpdateOne(filter, ...rest)
        ));
        const user = await makeUser('a@x.com');

        await expect(markActive(user._id, WEDNESDAY)).resolves.toBeUndefined();
        expect(logged).toHaveBeenCalledTimes(1);
        expect(await stat('day', '2026-12-09')).toBeNull();
        expect((await stat('week', '2026-12-07')).activeUsers).toBe(1);
    });

    test('logs and swallows a database error', async () => {
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(userModel, 'updateOne').mockRejectedValueOnce(new Error('db down'));

        await expect(markActive('64b000000000000000000001', WEDNESDAY)).resolves.toBeUndefined();
        expect(logged).toHaveBeenCalled();
    });
});

describe('countSignIn', () => {
    test('adds up sign-ins per Manila day without touching active users', async () => {
        await Promise.all([countSignIn(WEDNESDAY), countSignIn(WEDNESDAY)]);
        await countSignIn(new Date('2026-12-09T16:30:00Z'));

        expect(await stat('day', '2026-12-09')).toMatchObject({ signIns: 2, activeUsers: 0 });
        expect((await stat('day', '2026-12-10')).signIns).toBe(1);
    });

    test('logs and swallows a database error', async () => {
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(activityStatModel, 'updateOne').mockRejectedValueOnce(new Error('db down'));

        await expect(countSignIn(WEDNESDAY)).resolves.toBeUndefined();
        expect(logged).toHaveBeenCalled();
    });
});
