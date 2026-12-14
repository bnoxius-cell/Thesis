import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../app.js';
import classSessionModel from '../models/classSessionModel.js';
import classScanModel from '../models/classScanModel.js';
import facultyClassModel from '../models/facultyClassModel.js';
import fileModel from '../models/fileModel.js';
import userModel from '../models/userModel.js';
import accessLogModel from '../models/accessLogModel.js';
import { PHOTO_DAYS } from '../utils/classScan.js';
import { MAX_SAMPLES, SESSION_NOTICE_VERSION } from '../utils/classSession.js';
import { deleteSessionPhoto, deleteSessionPhotos, deleteSessions } from '../utils/classCascade.js';
import { expireSessionPhotos } from '../utils/classScanJob.js';
import { storeFile } from '../utils/storedFiles.js';
import { endSession, endStale } from '../utils/classSessionEnd.js';
import { deleteAccount } from '../utils/accountDeletion.js';
import { reloadFileLimits, setFileLimitsForTests } from '../utils/fileLimits.js';
import { setFileStoreForTests } from '../utils/fileStore.js';
import { createMemoryStore } from '../utils/fileStores/memoryStore.js';
import { resetRateLimits } from '../utils/rateLimit.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { makeJpeg } from './helpers/fileFixtures.js';
import {
    as, makeUser, makeTeacher, makeAdmin, makeClass, readyStudent, match, photoOf, scanClass,
} from './helpers/classScans.js';

// Class sessions (plan 47, batch S1).

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY_SECONDS = 24 * HOUR;
const T0 = new Date('2026-12-11T02:00:00.000Z');
const NO_CLASS = { success: false, message: 'Class not found.' };
const NO_SESSION = { success: false, message: 'Class session not found.' };

let store;

beforeAll(connectTestDB);
afterAll(async () => {
    reloadFileLimits();
    await closeTestDB();
});
beforeEach(async () => {
    await clearTestDB();
    resetRateLimits();
    setFileLimitsForTests({});
    store = createMemoryStore();
    setFileStoreForTests(store);
    vi.setSystemTime(T0);
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

// The server's clock, `seconds` after T0.
const at = (seconds) => vi.setSystemTime(T0.getTime() + seconds * 1000);
const time = (seconds) => new Date(T0.getTime() + seconds * 1000);

const sessionsUrl = (classId) => `/api/classes/teaching/${classId}/sessions`;
const sessionUrl = (classId, sessionId) => `${sessionsUrl(classId)}/${sessionId}`;
const START = {
    noticeConfirmed: true,
    noticeVersion: SESSION_NOTICE_VERSION,
    engineVersion: 'face-api-1.7.15-session-1',
    device: 'Chrome on Windows',
    withVideo: true,
};
const start = (user, classId, body = START) => as(user, request(app).post(sessionsUrl(classId))).send(body);
const send = (user, classId, sessionId, samples) => (
    as(user, request(app).post(`${sessionUrl(classId, sessionId)}/samples`)).send({ samples })
);
const finish = (user, classId, sessionId, body = {}) => (
    as(user, request(app).post(`${sessionUrl(classId, sessionId)}/finish`)).send(body)
);
const list = (user, classId) => as(user, request(app).get(sessionsUrl(classId)));
const read = (user, classId, sessionId) => as(user, request(app).get(sessionUrl(classId, sessionId)));
const change = (user, classId, sessionId, body) => as(user, request(app).patch(sessionUrl(classId, sessionId))).send(body);
const remove = (user, classId, sessionId) => as(user, request(app).delete(sessionUrl(classId, sessionId)));
const sessionIds = (user) => as(user, request(app).get('/api/classes/teaching/session-ids'));
const classRow = (classId) => facultyClassModel.findById(classId).lean();

const sample = (t, overrides = {}) => ({ t, relaxed: 6, neutral: 3, tense: 2, unsure: 1, smiling: 4, ...overrides });
const FIRST_BATCH = [sample(0), sample(15, { tense: 5 }), sample(30, { smiling: 0 }), sample(45, { relaxed: 0, unsure: 7 })];
// As a row holds them: no photo yet.
const stored = (samples) => samples.map((one) => ({ ...one, photo: null, photoDeletedAt: null }));

const setUp = async () => {
    const teacher = await makeTeacher();
    return { teacher, cls: await makeClass(teacher) };
};

// A session started at T0 whose first batch was stored at T0 + 50 s.
const recording = async ({ teacher, cls } = {}) => {
    const made = teacher ? { teacher, cls } : await setUp();
    at(0);
    const started = await start(made.teacher, made.cls.id);
    expect(started.status).toBe(201);
    const sessionId = started.body.session.id;
    at(50);
    expect((await send(made.teacher, made.cls.id, sessionId, FIRST_BATCH)).status).toBe(200);
    return { ...made, sessionId };
};

// The same session, ended by the teacher at T0 + 10 min.
const recorded = async (made) => {
    const session = await recording(made);
    at(10 * MINUTE);
    expect((await finish(session.teacher, session.cls.id, session.sessionId)).status).toBe(200);
    return session;
};

describe('starting a class session', () => {
    test("records the confirm with the server's time, claims the gap and keeps nothing about a student", async () => {
        const { teacher, cls } = await setUp();
        const res = await start(teacher, cls.id, { ...START, note: '  Quiz 2 ' });
        expect(res.status).toBe(201);
        expect(res.body.session).toEqual({
            id: expect.any(String),
            classId: cls.id,
            startedAt: T0.toISOString(),
            endedAt: null,
            state: 'recording',
            endReason: null,
            seconds: 0,
            note: 'Quiz 2',
            sampleCount: 0,
            totals: { relaxed: 0, neutral: 0, tense: 0, unsure: 0, smiling: 0 },
            video: { state: 'onDevice', device: 'Chrome on Windows' },
        });

        const row = await classSessionModel.findById(res.body.session.id).lean();
        expect(Object.keys(row).sort()).toEqual([
            '__v', '_id', 'class', 'createdAt', 'endReason', 'endedAt', 'engineVersion', 'faculty', 'intervalSeconds',
            'lastSampleAt', 'lastT', 'note', 'noticeConfirmedAt', 'noticeVersion', 'photoExpiresAt', 'sampleCount',
            'samples', 'startedAt', 'state', 'totals', 'updatedAt', 'video',
        ]);
        expect(row).toMatchObject({
            noticeVersion: SESSION_NOTICE_VERSION, noticeConfirmedAt: T0, engineVersion: START.engineVersion,
        });
        expect((await classRow(cls.id)).lastMoodAt).toEqual(T0);
    });

    test('without video, and with no note', async () => {
        const { teacher, cls } = await setUp();
        const res = await start(teacher, cls.id, { ...START, withVideo: false, device: 'Safari on iPhone' });
        expect(res.body.session).toMatchObject({ note: '', video: { state: 'none', device: 'Safari on iPhone' } });
    });

    test('refuses a missing or loose confirm, old wording and bad fields, and saves nothing', async () => {
        const { teacher, cls } = await setUp();
        const { noticeConfirmed, ...unconfirmed } = START;
        expect(noticeConfirmed).toBe(true);
        const bodies = [
            unconfirmed,
            { ...START, noticeConfirmed: false },
            { ...START, noticeConfirmed: 'true' },
            { ...START, noticeVersion: '2020-01-01' },
            { ...START, device: '<b>' },
            { ...START, device: 'x'.repeat(41) },
            { ...START, note: 'x'.repeat(201) },
            { ...START, withVideo: 'yes' },
            { ...START, engineVersion: '' },
        ];
        for (const body of bodies) {
            resetRateLimits();
            expect((await start(teacher, cls.id, body)).status).toBe(400);
        }
        expect((await start(teacher, cls.id, unconfirmed)).body.message).toBe('Confirm that your class knows first.');
        expect(await classSessionModel.countDocuments()).toBe(0);
        expect((await classRow(cls.id)).lastMoodAt).toBeNull();
    });

    test('one live session per teacher; one left 30 minutes with no readings is deleted', async () => {
        const { teacher, cls } = await setUp();
        const other = await makeClass(teacher, 'IT 302');
        const first = (await start(teacher, cls.id)).body.session.id;
        for (const classId of [cls.id, other.id]) {
            const res = await start(teacher, classId);
            expect(res.status).toBe(409);
            expect(res.body).toMatchObject({ code: 'already_recording', message: "You're already recording a class session. Stop it first." });
        }

        at(31 * MINUTE);
        expect((await start(teacher, other.id)).status).toBe(201);
        expect(await classSessionModel.exists({ _id: first })).toBeNull();
        expect(await classSessionModel.countDocuments()).toBe(1);
    });

    test('two starts at the same moment keep one', async () => {
        await classSessionModel.init();
        const { teacher, cls } = await setUp();
        const other = await makeClass(teacher, 'IT 302');
        const statuses = (await Promise.all([start(teacher, cls.id), start(teacher, other.id)])).map((res) => res.status);
        expect(statuses.sort()).toEqual([201, 409]);
        expect(await classSessionModel.countDocuments()).toBe(1);
    });

    test('allows 5 starts a minute', async () => {
        const { teacher, cls } = await setUp();
        for (let i = 0; i < 5; i += 1) expect((await start(teacher, cls.id)).status).toBe(i ? 409 : 201);
        expect((await start(teacher, cls.id)).status).toBe(429);
    });
});

describe('readings', () => {
    test('a batch is stored with totals the server adds up; sent again it changes nothing', async () => {
        const { teacher, cls, sessionId } = await recording();
        const row = await classSessionModel.findById(sessionId).lean();
        expect(row).toMatchObject({
            lastT: 45,
            lastSampleAt: time(50),
            sampleCount: 4,
            totals: { relaxed: 18, neutral: 12, tense: 11, unsure: 10, smiling: 12 },
        });
        expect(row.samples).toEqual(stored(FIRST_BATCH));

        const again = await send(teacher, cls.id, sessionId, FIRST_BATCH);
        expect(again.status).toBe(200);
        expect(again.body).toEqual({ success: true, lastT: 45 });
        expect(await classSessionModel.findById(sessionId).lean()).toEqual(row);
    });

    test('times rise by at least 5 seconds and never run ahead of the clock', async () => {
        const { teacher, cls, sessionId } = await recording();
        at(60);
        expect((await send(teacher, cls.id, sessionId, [sample(50)])).body.lastT).toBe(50);
        for (const samples of [[sample(52)], [sample(300)], [sample(60), sample(64)], [sample(70), sample(65)]]) {
            expect((await send(teacher, cls.id, sessionId, samples)).status).toBe(400);
        }
        // A batch whose first part was already stored adds only the rest.
        const res = await send(teacher, cls.id, sessionId, [sample(45), sample(50), sample(55)]);
        expect(res.body.lastT).toBe(55);
        expect((await classSessionModel.findById(sessionId).lean()).sampleCount).toBe(6);
    });

    test('each reading is whole counts under the six names, and a batch holds 1 to 40', async () => {
        const { teacher, cls, sessionId } = await recording();
        at(HOUR);
        const { smiling, ...missing } = sample(60);
        expect(smiling).toBe(4);
        const bad = [
            [sample(60, { smiling: 12 })],
            [sample(60, { relaxed: 98 })],
            [sample(60, { tense: 2.5 })],
            [sample(60, { neutral: -1 })],
            [sample(60, { relaxed: '6' })],
            [{ ...sample(60), name: 'Ana' }],
            [missing],
            [null],
            [[60, 6, 3, 2, 1, 4]],
            Array.from({ length: 41 }, (_, i) => sample(60 + 5 * i)),
            [],
            'x',
            undefined,
        ];
        for (const samples of bad) {
            resetRateLimits();
            expect((await send(teacher, cls.id, sessionId, samples)).status).toBe(400);
        }
        expect((await classSessionModel.findById(sessionId).lean()).sampleCount).toBe(4);

        // Exactly 100 faces is fine; no face at all is a gap, kept as one.
        const fine = [sample(60, { relaxed: 94 }), sample(65, { relaxed: 0, neutral: 0, tense: 0, unsure: 0, smiling: 0 })];
        expect((await send(teacher, cls.id, sessionId, fine)).status).toBe(200);
    });

    test('a reading past 180 minutes is refused', async () => {
        const { teacher, cls, sessionId } = await recording();
        at(4 * HOUR);
        expect((await send(teacher, cls.id, sessionId, [sample(180 * MINUTE + 5)])).status).toBe(400);
        expect((await send(teacher, cls.id, sessionId, [sample(180 * MINUTE)])).status).toBe(200);
    });

    test('the reading past the limit ends the session', async () => {
        const { teacher, cls, sessionId } = await recording();
        await classSessionModel.updateOne({ _id: sessionId }, { $set: { sampleCount: MAX_SAMPLES - 1, lastT: 100 } });
        at(200);
        expect((await send(teacher, cls.id, sessionId, [sample(105)])).body.lastT).toBe(105);
        const res = await send(teacher, cls.id, sessionId, [sample(110)]);
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('session_ended');
        expect(await classSessionModel.findById(sessionId).lean()).toMatchObject({
            state: 'ended', endReason: 'limit', endedAt: time(200), sampleCount: MAX_SAMPLES,
        });
        expect((await classRow(cls.id)).lastSessionAt).toEqual(time(200));
    });

    test('a batch stored in between answers retry and changes nothing', async () => {
        const { teacher, cls, sessionId } = await recording();
        const store = classSessionModel.findOneAndUpdate.bind(classSessionModel);
        vi.spyOn(classSessionModel, 'findOneAndUpdate').mockImplementationOnce((...args) => ({
            select: (fields) => ({
                lean: async () => {
                    await classSessionModel.updateOne({ _id: sessionId }, { $set: { lastT: 50 } });
                    return store(...args).select(fields).lean();
                },
            }),
        }));
        at(60);
        const res = await send(teacher, cls.id, sessionId, [sample(50)]);
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('retry');
        expect((await classSessionModel.findById(sessionId).lean()).sampleCount).toBe(4);
    });

    test('allows 20 batches a minute', async () => {
        const { teacher, cls, sessionId } = await recording();
        resetRateLimits();
        for (let i = 0; i < 20; i += 1) await send(teacher, cls.id, sessionId, FIRST_BATCH);
        expect((await send(teacher, cls.id, sessionId, FIRST_BATCH)).status).toBe(429);
    });
});

describe('finishing', () => {
    test('ends it at the server time; the gap counts from the end; sent again it answers the same', async () => {
        const { teacher, cls, sessionId } = await recording();
        at(10 * MINUTE);
        const res = await finish(teacher, cls.id, sessionId, { note: ' Midterm ' });
        expect(res.status).toBe(200);
        expect(res.body.session).toMatchObject({
            state: 'ended', endReason: 'stopped', endedAt: time(10 * MINUTE).toISOString(), note: 'Midterm', seconds: 45,
        });
        expect(await classRow(cls.id)).toMatchObject({ lastMoodAt: time(10 * MINUTE), lastSessionAt: time(10 * MINUTE) });
        const [listed] = (await as(teacher, request(app).get('/api/classes/teaching'))).body.classes;
        expect(listed.lastSessionAt).toBe(time(10 * MINUTE).toISOString());

        at(11 * MINUTE);
        const again = await finish(teacher, cls.id, sessionId, { note: 'Changed' });
        expect(again.status).toBe(200);
        expect(again.body.session).toEqual(res.body.session);

        const late = await send(teacher, cls.id, sessionId, [sample(60)]);
        expect(late.status).toBe(409);
        expect(late.body.code).toBe('session_ended');
    });

    test('a session with no readings is deleted; the gap from its start stays', async () => {
        const { teacher, cls } = await setUp();
        const sessionId = (await start(teacher, cls.id)).body.session.id;
        const res = await finish(teacher, cls.id, sessionId);
        expect(res.body).toEqual({ success: true, deleted: true });
        expect(await classSessionModel.countDocuments()).toBe(0);
        expect(await classRow(cls.id)).toMatchObject({ lastMoodAt: T0, lastSessionAt: null });
    });

    test('ends no later than the longest session allows', async () => {
        const { teacher, cls, sessionId } = await recording();
        at(5 * HOUR);
        const res = await finish(teacher, cls.id, sessionId);
        expect(res.body.session.endedAt).toBe(time(180 * MINUTE + 10).toISOString());
    });

    test('a bad note is refused and the session keeps recording', async () => {
        const { teacher, cls, sessionId } = await recording();
        expect((await finish(teacher, cls.id, sessionId, { note: 'x'.repeat(201) })).status).toBe(400);
        expect((await classSessionModel.findById(sessionId).lean()).state).toBe('recording');
    });

    test('a class deleted while its session ends takes the session', async () => {
        const { cls, sessionId } = await recording();
        const session = await classSessionModel.findById(sessionId).lean();
        await facultyClassModel.deleteOne({ _id: cls.id });
        expect(await endSession(session, { endReason: 'stopped', endedAt: time(60) })).toEqual({ classGone: true });
        expect(await classSessionModel.countDocuments()).toBe(0);
    });
});

describe('the gap between class scans and class sessions', () => {
    const expectGap = (res, until) => {
        expect(res.status).toBe(409);
        expect(res.body).toMatchObject({ success: false, code: 'mode_gap', availableAt: until.toISOString() });
    };

    test('a saved class scan blocks a session for 12 hours', async () => {
        const { teacher, cls } = await setUp();
        await readyStudent(cls, 1);
        expect((await scanClass(teacher, cls, [1])).status).toBe(201);
        const { createdAt } = await classScanModel.findOne().lean();

        const res = await start(teacher, cls.id);
        expectGap(res, new Date(createdAt.getTime() + 12 * HOUR * 1000));
        expect(res.body.message).toMatch(/^This class had a class scan in the last 12 hours\. Record a class session after /);
        expect(await classSessionModel.countDocuments()).toBe(0);

        vi.setSystemTime(createdAt.getTime() + (12 * HOUR + MINUTE) * 1000);
        expect((await start(teacher, cls.id)).status).toBe(201);
    });

    test('a live session blocks a scan; a finished one blocks it for 12 hours from its end', async () => {
        const { teacher, cls } = await setUp();
        await readyStudent(cls, 1);
        const { sessionId } = await recording({ teacher, cls });
        expectGap(await match(teacher, cls.id, [photoOf(1, 0)]), time(12 * HOUR));

        at(10 * MINUTE);
        expect((await finish(teacher, cls.id, sessionId)).status).toBe(200);

        at(10 * MINUTE + 12 * HOUR - MINUTE);
        expectGap(await match(teacher, cls.id, [photoOf(1, 0)]), time(10 * MINUTE + 12 * HOUR));
        at(10 * MINUTE + 12 * HOUR + MINUTE);
        expect((await match(teacher, cls.id, [photoOf(1, 0)])).status).toBe(200);
    });
});

describe('stale sessions', () => {
    test('listing ends a session with no reading for 30 minutes at its last reading', async () => {
        const { teacher, cls, sessionId } = await recording();
        at(50 + 29 * MINUTE);
        expect((await list(teacher, cls.id)).body.sessions[0].state).toBe('recording');
        at(50 + 31 * MINUTE);
        const [listed] = (await list(teacher, cls.id)).body.sessions;
        expect(listed).toMatchObject({ id: sessionId, state: 'ended', endReason: 'stale', endedAt: time(50).toISOString() });
        expect((await classRow(cls.id)).lastSessionAt).toEqual(time(50));
    });

    test('the hourly job ends them in every class and deletes the ones with no readings', async () => {
        const quiet = await recording();
        const empty = await setUp();
        at(0);
        const emptyId = (await start(empty.teacher, empty.cls.id)).body.session.id;
        at(20 * MINUTE);
        const fresh = await setUp();
        const freshId = (await start(fresh.teacher, fresh.cls.id)).body.session.id;

        at(40 * MINUTE);
        expect(await endStale({})).toBe(2);
        expect(await classSessionModel.findById(quiet.sessionId).lean()).toMatchObject({
            state: 'ended', endReason: 'stale', endedAt: time(50),
        });
        expect(await classSessionModel.exists({ _id: emptyId })).toBeNull();
        expect((await classSessionModel.findById(freshId).lean()).state).toBe('recording');
    });
});

describe('who can use class sessions', () => {
    const everyRoute = async (user, classId, sessionId) => [
        await start(user, classId),
        await list(user, classId),
        await read(user, classId, sessionId),
        await send(user, classId, sessionId, [sample(60)]),
        await finish(user, classId, sessionId),
        await change(user, classId, sessionId, { note: 'x' }),
        await remove(user, classId, sessionId),
    ];

    test('only faculty who accepted the current agreement', async () => {
        const { teacher, cls, sessionId } = await recording();
        const before = await classSessionModel.findById(sessionId).lean();
        for (const res of [...await everyRoute(await makeUser(), cls.id, sessionId), await sessionIds(await makeUser())]) {
            expect(res.status).toBe(404);
        }

        await teacher.updateOne({ facultyAgreementVersion: '2020-01-01' });
        for (const res of [...await everyRoute(teacher, cls.id, sessionId), await sessionIds(teacher)]) {
            expect(res.status).toBe(403);
            expect(res.body.code).toBe('needs_agreement');
        }
        expect(await classSessionModel.findById(sessionId).lean()).toEqual(before);
    });

    test("teacher B gets 404 on teacher A's class and sessions, on every route", async () => {
        const { cls, sessionId } = await recording();
        const before = await classSessionModel.findById(sessionId).lean();
        const b = await makeTeacher();
        const bClass = await makeClass(b, 'IT 302');
        const [started, listed, ...onSession] = await everyRoute(b, cls.id, sessionId);
        expect(started.body).toEqual(NO_CLASS);
        expect(listed.body).toEqual(NO_CLASS);
        for (const res of onSession) expect(res.body).toEqual(NO_SESSION);
        // Through B's own class too.
        for (const res of (await everyRoute(b, bClass.id, sessionId)).slice(2)) expect(res.body).toEqual(NO_SESSION);
        expect(await classSessionModel.findById(sessionId).lean()).toEqual(before);
    });

    test('malformed ids answer 404', async () => {
        const { teacher, cls } = await recording();
        for (const id of ['nope', new mongoose.Types.ObjectId()]) {
            expect((await read(teacher, cls.id, id)).body).toEqual(NO_SESSION);
            expect((await finish(teacher, cls.id, id)).body).toEqual(NO_SESSION);
            expect((await remove(teacher, cls.id, id)).status).toBe(404);
        }
        expect((await list(teacher, 'nope')).body).toEqual(NO_CLASS);
        expect((await start(teacher, 'nope')).body).toEqual(NO_CLASS);
    });
});

describe('reading sessions', () => {
    test('the list is newest first without samples; one session has them', async () => {
        const made = await recorded();
        at(HOUR);
        const later = (await start(made.teacher, made.cls.id)).body.session.id;
        const { sessions } = (await list(made.teacher, made.cls.id)).body;
        expect(sessions.map(({ id }) => id)).toEqual([later, made.sessionId]);
        expect(sessions.every((session) => !('samples' in session))).toBe(true);

        const { session } = (await read(made.teacher, made.cls.id, made.sessionId)).body;
        expect(session).toMatchObject({ id: made.sessionId, state: 'ended', sampleCount: 4, samples: stored(FIRST_BATCH) });
    });

    test("session ids are every one of this teacher's, in any class, and no one else's", async () => {
        const mine = await recorded();
        const otherClass = await makeClass(mine.teacher, 'IT 302');
        at(HOUR);
        const second = (await start(mine.teacher, otherClass.id)).body.session.id;
        await recorded();
        const res = await sessionIds(mine.teacher);
        expect(res.status).toBe(200);
        expect(res.body.ids.sort()).toEqual([mine.sessionId, second].sort());
    });
});

describe('changing a session', () => {
    test('the note, and the video once: deleted or missing, only while it is on the device', async () => {
        const { teacher, cls, sessionId } = await recorded();
        const noted = await change(teacher, cls.id, sessionId, { note: '  After the quiz ' });
        expect(noted.status).toBe(200);
        expect(noted.body.session).toMatchObject({ note: 'After the quiz', video: { state: 'onDevice' } });
        expect('samples' in noted.body.session).toBe(false);

        for (const body of [{}, { note: 'x'.repeat(201) }, { videoState: 'onDevice' }, { videoState: 'none' }, { videoState: 'gone' }]) {
            expect((await change(teacher, cls.id, sessionId, body)).status).toBe(400);
        }
        expect((await change(teacher, cls.id, sessionId, { videoState: 'deleted' })).body.session.video.state).toBe('deleted');
        const again = await change(teacher, cls.id, sessionId, { videoState: 'missing' });
        expect(again.status).toBe(400);
        expect(again.body.message).toBe('Nothing to change.');
    });

    test('a session recorded without video has nothing to mark', async () => {
        const { teacher, cls } = await setUp();
        const sessionId = (await start(teacher, cls.id, { ...START, withVideo: false })).body.session.id;
        expect((await change(teacher, cls.id, sessionId, { videoState: 'missing' })).status).toBe(400);
    });
});

describe('deleting', () => {
    test('one session', async () => {
        const { teacher, cls, sessionId } = await recorded();
        expect((await remove(teacher, cls.id, sessionId)).status).toBe(200);
        expect(await classSessionModel.countDocuments()).toBe(0);
        expect((await read(teacher, cls.id, sessionId)).status).toBe(404);
    });

    test("a class takes its sessions; the teacher's other class keeps its own", async () => {
        const made = await recorded();
        const other = await makeClass(made.teacher, 'IT 302');
        at(HOUR);
        const kept = (await start(made.teacher, other.id)).body.session.id;
        expect((await as(made.teacher, request(app).delete(`/api/classes/teaching/${made.cls.id}`))).status).toBe(200);
        expect((await classSessionModel.find().lean()).map(({ _id }) => String(_id))).toEqual([kept]);
    });

    // The recorded session with a stored photo on its first two samples (there's no upload route yet).
    const withPhotos = async (session) => {
        const photos = [];
        for (const index of [0, 1]) {
            const file = await storeFile({
                ownerId: session.teacher._id,
                scope: 'classSession',
                refs: { session: session.sessionId },
                file: { buffer: makeJpeg(1600, 1200), name: 'class-session.jpg', ext: 'jpg', mimeType: 'image/jpeg' },
            });
            await classSessionModel.updateOne({ _id: session.sessionId }, { $set: { [`samples.${index}.photo`]: file._id } });
            photos.push(file._id);
        }
        await classSessionModel.updateOne({ _id: session.sessionId }, { $set: { photoExpiresAt: time(PHOTO_DAYS * DAY_SECONDS) } });
        return { ...session, photos };
    };
    const row = (sessionId) => classSessionModel.findById(sessionId).lean();

    test('one photo goes with its file; the other and the counts stay', async () => {
        const { sessionId, photos } = await withPhotos(await recorded());
        const before = await row(sessionId);

        await deleteSessionPhoto(sessionId, photos[0], time(HOUR));
        const after = await row(sessionId);
        expect(after.samples[0]).toEqual({ ...before.samples[0], photo: null, photoDeletedAt: time(HOUR) });
        expect(after.samples.slice(1)).toEqual(before.samples.slice(1));
        expect((await fileModel.find().lean()).map(({ _id }) => _id)).toEqual([photos[1]]);
        expect(store.size()).toBe(1);
    });

    test('photos are kept 29 days and deleted at 30; counts and totals stay', async () => {
        const { sessionId, photos } = await withPhotos(await recorded());
        await deleteSessionPhoto(sessionId, photos[0], time(HOUR));
        const before = await row(sessionId);
        const expiry = time(PHOTO_DAYS * DAY_SECONDS);

        expect(await expireSessionPhotos(time((PHOTO_DAYS - 1) * DAY_SECONDS))).toBe(0);
        expect(store.size()).toBe(1);
        expect(await expireSessionPhotos(expiry)).toBe(1);

        const after = await row(sessionId);
        expect(after.samples.map(({ photo, photoDeletedAt }) => [photo, photoDeletedAt])).toEqual([
            [null, time(HOUR)], [null, expiry], [null, null], [null, null],
        ]);
        expect(after.totals).toEqual(before.totals);
        expect(after.sampleCount).toBe(before.sampleCount);
        expect(await fileModel.countDocuments()).toBe(0);
        expect(store.size()).toBe(0);
        expect((await userModel.findById((await row(sessionId)).faculty).lean()).storageUsedBytes).toBe(0);
        expect(await expireSessionPhotos(expiry)).toBe(0);
    });

    test('files are marked to be removed when the store is off', async () => {
        await withPhotos(await recorded());
        setFileLimitsForTests({ availability: { on: false, store: null, reason: 'disabled' } });
        expect(await expireSessionPhotos(time(PHOTO_DAYS * DAY_SECONDS))).toBe(2);
        expect((await fileModel.find().lean()).map(({ state }) => state)).toEqual(['removing', 'removing']);
    });

    test('a session recorded as video, with no photo keys, is left as it was', async () => {
        const { teacher, sessionId } = await recorded();
        await classSessionModel.collection.updateOne(
            { _id: new mongoose.Types.ObjectId(sessionId) },
            { $unset: { intervalSeconds: '', photoExpiresAt: '', 'samples.$[].photo': '', 'samples.$[].photoDeletedAt': '' } },
        );
        const before = await row(sessionId);

        expect(await deleteSessionPhotos({ faculty: teacher._id })).toBe(0);
        expect(await expireSessionPhotos(time(365 * DAY_SECONDS))).toBe(0);
        expect(await row(sessionId)).toEqual(before);
        expect(await deleteSessions({ faculty: teacher._id })).toBe(1);
    });

    test("a session's photos go with it when its class or its teacher's account is deleted", async () => {
        const first = await withPhotos(await recorded());
        expect((await as(first.teacher, request(app).delete(`/api/classes/teaching/${first.cls.id}`))).status).toBe(200);
        expect(await classSessionModel.countDocuments()).toBe(0);
        expect(await fileModel.countDocuments()).toBe(0);
        expect(store.size()).toBe(0);

        const second = await withPhotos(await recorded());
        const student = await makeUser();
        await as(student, request(app).post('/api/classes/join')).send({ code: second.cls.joinCode });
        await deleteAccount(student._id);
        expect(store.size()).toBe(2);
        await deleteAccount(second.teacher._id);
        expect(await classSessionModel.countDocuments()).toBe(0);
        expect(await fileModel.countDocuments()).toBe(0);
        expect(store.size()).toBe(0);
    });

    test("a student's account leaves the sessions alone; the teacher's takes them", async () => {
        const made = await recorded();
        const student = await makeUser();
        await as(student, request(app).post('/api/classes/join')).send({ code: made.cls.joinCode });
        const before = await classSessionModel.find().lean();

        await deleteAccount(student._id);
        expect(await classSessionModel.find().lean()).toEqual(before);
        await deleteAccount(made.teacher._id);
        expect(await classSessionModel.countDocuments()).toBe(0);
    });
});

describe('the access log', () => {
    test('a session photo read names its class and session, and no student', async () => {
        const { teacher, cls, sessionId } = await recorded();
        const read = { actor: teacher._id, actorRole: 'faculty', action: 'sessionPhoto', class: cls.id };
        await expect(accessLogModel.create(read)).rejects.toThrow(/session/);
        await accessLogModel.create({ ...read, session: sessionId });

        const [entry] = (await as(await makeAdmin(), request(app).get('/api/admin/access-log'))).body.entries;
        expect(entry).toMatchObject({
            action: 'sessionPhoto', classId: cls.id, sessionId, moodId: null, scanId: null, subjects: [],
        });
    });
});

describe('what students see', () => {
    test('how many sessions each class had and when the last ended; live ones are not counted', async () => {
        const made = await recorded();
        at(HOUR);
        const second = (await start(made.teacher, made.cls.id)).body.session.id;
        at(HOUR + 50);
        await send(made.teacher, made.cls.id, second, FIRST_BATCH);
        at(2 * HOUR);
        await finish(made.teacher, made.cls.id, second);
        const quiet = await makeClass(made.teacher, 'IT 302');
        at(3 * HOUR);
        await start(made.teacher, quiet.id);

        const student = await makeUser();
        for (const { joinCode } of [made.cls, quiet]) {
            await as(student, request(app).post('/api/classes/join')).send({ code: joinCode });
        }
        const { classes } = (await as(student, request(app).get('/api/classes/mine'))).body;
        expect(classes.map(({ sessions }) => sessions)).toEqual([
            { count: 2, lastAt: time(2 * HOUR).toISOString() },
            null,
        ]);
    });
});
