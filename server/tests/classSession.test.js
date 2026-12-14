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
import { SESSION_NOTICE_VERSION, STALE_MINUTES } from '../utils/classSession.js';
import { deleteClass, deleteSessionPhoto, deleteSessionPhotos, deleteSessions } from '../utils/classCascade.js';
import { expireSessionPhotos } from '../utils/classScanJob.js';
import { endSession, endStale } from '../utils/classSessionEnd.js';
import { deleteAccount } from '../utils/accountDeletion.js';
import { reloadFileLimits, setFileLimitsForTests } from '../utils/fileLimits.js';
import { setFileStoreForTests } from '../utils/fileStore.js';
import { createMemoryStore } from '../utils/fileStores/memoryStore.js';
import { resetRateLimits } from '../utils/rateLimit.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { makeJpeg, makePng } from './helpers/fileFixtures.js';
import {
    as, rawPost, makeUser, makeTeacher, makeAdmin, makeClass, readyStudent, match, photoOf, scanClass,
} from './helpers/classScans.js';

// Class sessions (plans 47 and 51): the server side.

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY_SECONDS = 24 * HOUR;
const T0 = new Date('2026-12-11T02:00:00.000Z');
const NO_CLASS = { success: false, message: 'Class not found.' };
const NO_SESSION = { success: false, message: 'Class session not found.' };
const PHOTO_GONE = { success: false, message: "This photo isn't kept any more." };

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
    engineVersion: 'face-api-1.7.15-session-2',
    intervalSeconds: 30,
};
const start = (user, classId, body = START) => as(user, request(app).post(sessionsUrl(classId))).send(body);
const sample = (t, overrides = {}) => ({ t, relaxed: 6, neutral: 3, tense: 2, unsure: 1, smiling: 4, ...overrides });
// One photo with its counts, as the device sends it. `text` replaces the JSON; null sends no photo.
const send = (user, classId, sessionId, counts, { photo = makeJpeg(1600, 1200), text = JSON.stringify(counts) } = {}) => {
    const req = as(user, request(app).post(`${sessionUrl(classId, sessionId)}/photos`));
    req.field('sample', text);
    if (photo) req.attach('photo', photo, 'class-session.jpg');
    return req;
};
const photoUrl = (classId, sessionId, photoId) => `${sessionUrl(classId, sessionId)}/photos/${photoId}`;
const link = (user, classId, sessionId, photoId) => (
    as(user, request(app).post(`${photoUrl(classId, sessionId, photoId)}/link`))
);
const dropPhoto = (user, classId, sessionId, photoId) => as(user, request(app).delete(photoUrl(classId, sessionId, photoId)));
const finish = (user, classId, sessionId, body = {}) => (
    as(user, request(app).post(`${sessionUrl(classId, sessionId)}/finish`)).send(body)
);
const list = (user, classId) => as(user, request(app).get(sessionsUrl(classId)));
const read = (user, classId, sessionId) => as(user, request(app).get(sessionUrl(classId, sessionId)));
const change = (user, classId, sessionId, body) => as(user, request(app).patch(sessionUrl(classId, sessionId))).send(body);
const remove = (user, classId, sessionId) => as(user, request(app).delete(sessionUrl(classId, sessionId)));
const classRow = (classId) => facultyClassModel.findById(classId).lean();
const row = (sessionId) => classSessionModel.findById(sessionId).lean();
const photosOf = async (sessionId) => (await row(sessionId)).samples.map(({ photo }) => String(photo));

const PHOTOS = [sample(0), sample(45, { tense: 5 })];
// As the report answers them.
const shown = (samples) => samples.map((one) => ({ ...one, photoId: expect.any(String), photoDeleted: false }));

const setUp = async () => {
    const teacher = await makeTeacher();
    return { teacher, cls: await makeClass(teacher) };
};

// A session started at T0 with two photos, stored at T0 + 50 s.
const recording = async ({ teacher, cls } = {}) => {
    const made = teacher ? { teacher, cls } : await setUp();
    at(0);
    const started = await start(made.teacher, made.cls.id);
    expect(started.status).toBe(201);
    const sessionId = started.body.session.id;
    at(50);
    for (const counts of PHOTOS) expect((await send(made.teacher, made.cls.id, sessionId, counts)).status).toBe(201);
    return { ...made, sessionId };
};

// The same session, ended by the teacher at T0 + 10 min.
const recorded = async (made) => {
    const session = await recording(made);
    at(10 * MINUTE);
    expect((await finish(session.teacher, session.cls.id, session.sessionId)).status).toBe(200);
    return session;
};

// A session recorded as video, as plan 47 wrote it: no interval, no photo keys, a `video` field.
const oldSession = async ({ teacher, cls }) => {
    const samples = Array.from({ length: 40 }, (_, i) => sample(i * 15));
    const { insertedId } = await classSessionModel.collection.insertOne({
        class: new mongoose.Types.ObjectId(cls.id),
        faculty: teacher._id,
        note: '',
        noticeVersion: '2026-12-11.1',
        noticeConfirmedAt: T0,
        engineVersion: 'face-api-1.7.15-session-1',
        state: 'ended',
        endReason: 'stopped',
        startedAt: T0,
        endedAt: time(600),
        lastSampleAt: time(600),
        lastT: samples.at(-1).t,
        sampleCount: samples.length,
        samples,
        totals: { relaxed: 240, neutral: 120, tense: 80, unsure: 40, smiling: 160 },
        video: { state: 'onDevice', device: 'Chrome on Windows' },
    });
    return { sessionId: String(insertedId), samples };
};

const expectNoFiles = async () => {
    expect(await fileModel.countDocuments()).toBe(0);
    expect(store.size()).toBe(0);
};

describe('starting a class session', () => {
    test("records the confirm with the server's time, claims the gap and keeps nothing about a student", async () => {
        const { teacher, cls } = await setUp();
        const res = await start(teacher, cls.id, { ...START, intervalSeconds: 300, note: '  Quiz 2 ' });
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
            intervalSeconds: 300,
            photoCount: 0,
            photosKeptUntil: null,
        });

        const stored = await row(res.body.session.id);
        expect(Object.keys(stored).sort()).toEqual([
            '__v', '_id', 'class', 'createdAt', 'endReason', 'endedAt', 'engineVersion', 'faculty', 'intervalSeconds',
            'lastSampleAt', 'lastT', 'note', 'noticeConfirmedAt', 'noticeVersion', 'photoExpiresAt', 'sampleCount',
            'samples', 'startedAt', 'state', 'totals', 'updatedAt',
        ]);
        expect(stored).toMatchObject({
            noticeVersion: SESSION_NOTICE_VERSION,
            noticeConfirmedAt: T0,
            engineVersion: START.engineVersion,
            intervalSeconds: 300,
            photoExpiresAt: time(PHOTO_DAYS * DAY_SECONDS),
        });
        expect((await classRow(cls.id)).lastMoodAt).toEqual(T0);
    });

    test('refuses a missing or loose confirm, old wording and bad fields, and saves nothing', async () => {
        const { teacher, cls } = await setUp();
        const { noticeConfirmed, ...unconfirmed } = START;
        expect(noticeConfirmed).toBe(true);
        const { intervalSeconds, ...noInterval } = START;
        expect(intervalSeconds).toBe(30);
        const bodies = [
            unconfirmed,
            noInterval,
            { ...START, noticeConfirmed: false },
            { ...START, noticeConfirmed: 'true' },
            { ...START, noticeVersion: '2020-01-01' },
            { ...START, intervalSeconds: 45 },
            { ...START, intervalSeconds: '300' },
            { ...START, note: 'x'.repeat(201) },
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

    test("ends the teacher's own live session first, at its last photo, and no one else's", async () => {
        const made = await recording();
        const theirs = await recording();
        const other = await makeClass(made.teacher, 'IT 302');
        at(5 * MINUTE);
        const res = await start(made.teacher, other.id);
        expect(res.status).toBe(201);
        expect(await row(made.sessionId)).toMatchObject({ state: 'ended', endReason: 'stopped', endedAt: time(50) });
        expect((await classRow(made.cls.id)).lastSessionAt).toEqual(time(50));
        expect((await row(theirs.sessionId)).state).toBe('recording');

        // One with no photo yet is just deleted.
        expect((await start(made.teacher, other.id)).status).toBe(201);
        expect(await row(res.body.session.id)).toBeNull();
        expect(await classSessionModel.countDocuments({ faculty: made.teacher._id, state: 'recording' })).toBe(1);
    });

    test('a start refused for the gap leaves the live session running', async () => {
        const { teacher, cls } = await setUp();
        const scanned = await makeClass(teacher, 'IT 302');
        const live = (await start(teacher, cls.id)).body.session.id;
        await facultyClassModel.updateOne({ _id: scanned.id }, { $set: { lastScanAt: T0 } });
        expect((await start(teacher, scanned.id)).body.code).toBe('mode_gap');
        expect((await row(live)).state).toBe('recording');
    });

    test('a scan saved while a start is running refuses it and leaves the live session running', async () => {
        const { teacher, cls } = await setUp();
        const scanned = await makeClass(teacher, 'IT 302');
        const live = (await start(teacher, cls.id)).body.session.id;
        // The scan lands after the class was read, just as the start claims the gap.
        const claim = facultyClassModel.findOneAndUpdate.bind(facultyClassModel);
        vi.spyOn(facultyClassModel, 'findOneAndUpdate').mockImplementationOnce((...args) => ({
            lean: async () => {
                await facultyClassModel.updateOne({ _id: scanned.id }, { $set: { lastScanAt: T0 } });
                return claim(...args).lean();
            },
        }));
        const res = await start(teacher, scanned.id);
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('mode_gap');
        expect((await row(live)).state).toBe('recording');
    });

    test('a session started at the same instant keeps one', async () => {
        await classSessionModel.init();
        const { teacher, cls } = await setUp();
        const create = classSessionModel.create.bind(classSessionModel);
        // Another start gets its row in between the check and the create.
        vi.spyOn(classSessionModel, 'create').mockImplementationOnce(async (fields) => {
            await create(fields);
            return create(fields);
        });
        const res = await start(teacher, cls.id);
        expect(res.status).toBe(409);
        expect(res.body).toMatchObject({
            code: 'already_recording', message: 'You already have a class session running. Stop it first.',
        });
        expect(await classSessionModel.countDocuments()).toBe(1);
    });

    test('allows 5 starts a minute', async () => {
        const { teacher, cls } = await setUp();
        for (let i = 0; i < 5; i += 1) expect((await start(teacher, cls.id)).status).toBe(201);
        expect((await start(teacher, cls.id)).status).toBe(429);
    });
});

describe('photos', () => {
    const started = async (body = START) => {
        const made = await setUp();
        const sessionId = (await start(made.teacher, made.cls.id, body)).body.session.id;
        return { ...made, sessionId };
    };

    test('a photo is stored with its counts; the server adds up the totals; sent again it changes nothing', async () => {
        const { teacher, cls, sessionId } = await started({ ...START, intervalSeconds: 300 });
        const res = await send(teacher, cls.id, sessionId, sample(0));
        expect(res.status).toBe(201);
        expect(res.body).toEqual({ success: true, lastT: 0, photoCount: 1, photoSaved: true });

        const before = await row(sessionId);
        expect(before).toMatchObject({
            lastT: 0, lastSampleAt: T0, sampleCount: 1, totals: { relaxed: 6, neutral: 3, tense: 2, unsure: 1, smiling: 4 },
        });
        expect(before.samples).toEqual([{ ...sample(0), photo: expect.anything(), photoDeletedAt: null }]);
        expect(await fileModel.find().lean()).toMatchObject([{
            _id: before.samples[0].photo, scope: 'classSession', session: before._id, owner: teacher._id,
            mimeType: 'image/jpeg', width: 1600, height: 1200, state: 'ready',
        }]);

        const again = await send(teacher, cls.id, sessionId, sample(0));
        expect(again.status).toBe(200);
        expect(again.body).toEqual({ success: true, lastT: 0, photoCount: 1 });
        expect(await row(sessionId)).toEqual(before);
        expect(await fileModel.countDocuments()).toBe(1);
    });

    test('photos come at least an interval apart and never run ahead of the clock', async () => {
        const { teacher, cls, sessionId } = await started({ ...START, intervalSeconds: 300 });
        await send(teacher, cls.id, sessionId, sample(0));
        at(300);
        expect((await send(teacher, cls.id, sessionId, sample(290))).status).toBe(400);
        expect((await send(teacher, cls.id, sessionId, sample(311))).status).toBe(400);
        expect((await send(teacher, cls.id, sessionId, sample(296))).status).toBe(201);
        expect(await fileModel.countDocuments()).toBe(2);
    });

    test('keeps 3 photos a session, also after one of them is deleted', async () => {
        const { teacher, cls, sessionId } = await recording();
        at(200);
        expect((await send(teacher, cls.id, sessionId, sample(100))).body.photoCount).toBe(3);
        const [first] = await photosOf(sessionId);
        expect((await dropPhoto(teacher, cls.id, sessionId, first)).status).toBe(200);

        resetRateLimits();
        const res = await send(teacher, cls.id, sessionId, sample(150));
        expect(res.status).toBe(409);
        expect(res.body).toEqual({ success: false, code: 'photos_full', message: 'This session already has 3 photos.' });
        // A resend of one it has is still answered.
        expect((await send(teacher, cls.id, sessionId, sample(100))).status).toBe(200);
        expect(await fileModel.countDocuments()).toBe(2);
        expect((await row(sessionId)).sampleCount).toBe(3);
    });

    test('photos sent at the same moment never pass 3, and leave no spare file', async () => {
        const { teacher, cls, sessionId } = await recording();
        at(300);
        const sent = await Promise.all([80, 120, 160, 200, 240].map((t) => send(teacher, cls.id, sessionId, sample(t))));
        expect(sent.filter(({ status }) => status === 201)).toHaveLength(1);
        const stored = await row(sessionId);
        expect(stored.sampleCount).toBe(3);
        expect(stored.samples).toHaveLength(3);
        expect(await fileModel.countDocuments()).toBe(3);
        expect(store.size()).toBe(3);
    });

    test('a refused photo writes nothing', async () => {
        const { teacher, cls, sessionId } = await started();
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
            [[sample(60)]],
            [sample(180 * MINUTE + 5)],
            [sample(60), { text: 'x' }],
            [sample(60), { photo: null }],
            [sample(60), { photo: makePng() }],
            [sample(60), { photo: makeJpeg(1601, 1200) }],
        ];
        for (const [counts, options] of bad) {
            resetRateLimits();
            expect((await send(teacher, cls.id, sessionId, counts, options)).status).toBe(400);
        }
        resetRateLimits();
        const noFace = await send(teacher, cls.id, sessionId, sample(60, { relaxed: 0, neutral: 0, tense: 0, smiling: 0 }));
        expect(noFace.status).toBe(400);
        expect(noFace.body.message).toBe("No face could be read in this photo, so it wasn't kept.");

        // Over the limit, refused on the declared length, before the body is read.
        resetRateLimits();
        const server = app.listen(0, '127.0.0.1');
        await new Promise((resolve) => { server.once('listening', resolve); });
        const big = await rawPost(
            server.address().port, `${sessionUrl(cls.id, sessionId)}/photos`, teacher,
            { 'content-length': String(2 * 1024 * 1024) },
        );
        await new Promise((resolve) => { server.close(resolve); });
        expect(big.status).toBe(413);

        expect((await row(sessionId)).sampleCount).toBe(0);
        await expectNoFiles();
    });

    test('allows 5 photos a minute', async () => {
        const { teacher, cls, sessionId } = await recording();
        resetRateLimits();
        for (let i = 0; i < 5; i += 1) expect((await send(teacher, cls.id, sessionId, sample(0))).status).toBe(200);
        expect((await send(teacher, cls.id, sessionId, sample(0))).status).toBe(429);
    });

    test('an ended session and one recorded as video take no photos', async () => {
        const made = await recorded();
        const old = await oldSession(made);
        for (const sessionId of [made.sessionId, old.sessionId]) {
            resetRateLimits();
            const res = await send(made.teacher, made.cls.id, sessionId, sample(599));
            expect(res.status).toBe(409);
            expect(res.body.code).toBe('session_ended');
        }
        expect(await fileModel.countDocuments()).toBe(2);
    });

    test('with files off the counts are kept without the photo', async () => {
        const { teacher, cls, sessionId } = await started();
        setFileLimitsForTests({ availability: { on: false, store: null, reason: 'disabled' } });
        const res = await send(teacher, cls.id, sessionId, sample(0));
        expect(res.status).toBe(201);
        expect(res.body).toEqual({
            success: true, lastT: 0, photoCount: 1, photoSaved: false,
            message: "Files are off right now, so the photo wasn't kept. The counts were saved.",
        });
        expect((await row(sessionId)).samples[0].photo).toBeNull();
        expect(await fileModel.countDocuments()).toBe(0);
    });

    // Runs `action` between the photo being stored and its sample being added.
    const beforeSample = (action) => {
        const update = classSessionModel.findOneAndUpdate.bind(classSessionModel);
        vi.spyOn(classSessionModel, 'findOneAndUpdate').mockImplementationOnce((...args) => ({
            select: (fields) => ({
                lean: async () => {
                    await action();
                    return update(...args).select(fields).lean();
                },
            }),
        }));
    };

    test.each([
        ['another photo got in first', (id) => classSessionModel.updateOne({ _id: id }, { $set: { lastT: 5 } }), 409, 'retry'],
        ['the session ended', (id) => classSessionModel.updateOne({ _id: id }, { $set: { state: 'ended' } }), 409, 'session_ended'],
        ['the session filled up', (id) => classSessionModel.updateOne({ _id: id }, { $set: { sampleCount: 3, lastT: 5 } }), 409, 'photos_full'],
        ['the session was deleted', (id) => deleteSessions({ _id: id }), 404, undefined],
    ])('%s while a photo was saving: the file is taken back', async (_, action, status, code) => {
        const { teacher, cls, sessionId } = await started();
        beforeSample(() => action(sessionId));
        const res = await send(teacher, cls.id, sessionId, sample(0));
        expect(res.status).toBe(status);
        expect(res.body.code).toBe(code);
        await expectNoFiles();
    });

    test('a class deleted while a photo was saving leaves neither the session nor the file', async () => {
        const { teacher, cls, sessionId } = await started();
        beforeSample(() => deleteClass(cls.id));
        expect((await send(teacher, cls.id, sessionId, sample(0))).status).toBe(404);
        expect(await classSessionModel.countDocuments()).toBe(0);
        await expectNoFiles();
    });

    test('a failed save takes the file back', async () => {
        const { teacher, cls, sessionId } = await started();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        beforeSample(() => { throw new Error('boom'); });
        expect((await send(teacher, cls.id, sessionId, sample(0))).status).toBe(500);
        await expectNoFiles();
    });

    test('a photo saved while its session is being deleted goes too', async () => {
        const { teacher, cls, sessionId } = await recording();
        const deleteMany = classSessionModel.deleteMany.bind(classSessionModel);
        // After the deletion has removed the photos it found, before the row goes.
        vi.spyOn(classSessionModel, 'deleteMany').mockImplementationOnce(async (filter) => {
            at(200);
            expect((await send(teacher, cls.id, sessionId, sample(100))).status).toBe(201);
            return deleteMany(filter);
        });
        expect((await remove(teacher, cls.id, sessionId)).status).toBe(200);
        expect(await classSessionModel.countDocuments()).toBe(0);
        await expectNoFiles();
    });
});

describe('one photo', () => {
    test("its teacher gets a link, and each one is logged; nobody else does", async () => {
        const { teacher, cls, sessionId } = await recorded();
        const [photoId] = await photosOf(sessionId);
        const res = await link(teacher, cls.id, sessionId, photoId);
        expect(res.status).toBe(200);
        expect(res.body.link).toEqual({ url: expect.any(String), expiresAt: expect.any(String) });
        expect(res.headers['cache-control']).toBe('no-store');
        const logged = await accessLogModel.find().lean();
        expect(logged).toMatchObject([{ actor: teacher._id, actorRole: 'faculty', action: 'sessionPhoto', subjects: [] }]);
        expect(String(logged[0].session)).toBe(sessionId);

        for (const user of [await makeTeacher(), await makeAdmin(), await makeUser()]) {
            expect((await link(user, cls.id, sessionId, photoId)).status).toBe(404);
        }
        expect(await accessLogModel.countDocuments()).toBe(1);
    });

    test('deleting it keeps its counts and the totals; then it is gone', async () => {
        const { teacher, cls, sessionId } = await recorded();
        const [first, second] = await photosOf(sessionId);
        const { totals } = await row(sessionId);

        const res = await dropPhoto(teacher, cls.id, sessionId, first);
        expect(res.status).toBe(200);
        expect(res.body.session).toMatchObject({
            photoCount: 1,
            photosKeptUntil: time(PHOTO_DAYS * DAY_SECONDS).toISOString(),
            totals,
            samples: [
                { ...PHOTOS[0], photoId: null, photoDeleted: true },
                { ...PHOTOS[1], photoId: second, photoDeleted: false },
            ],
        });
        expect((await fileModel.find().lean()).map(({ _id }) => String(_id))).toEqual([second]);

        for (const answer of [
            await dropPhoto(teacher, cls.id, sessionId, first),
            await dropPhoto(teacher, cls.id, sessionId, 'nope'),
            await link(teacher, cls.id, sessionId, first),
            await link(teacher, cls.id, sessionId, new mongoose.Types.ObjectId()),
        ]) {
            expect(answer.status).toBe(404);
            expect(answer.body).toEqual(PHOTO_GONE);
        }
        expect(await accessLogModel.countDocuments()).toBe(0);
    });

    test('past its date it is refused, even before the hourly job deletes it', async () => {
        const { teacher, cls, sessionId } = await recorded();
        const [photoId] = await photosOf(sessionId);
        at(PHOTO_DAYS * DAY_SECONDS);
        const res = await link(teacher, cls.id, sessionId, photoId);
        expect(res.status).toBe(410);
        expect(res.body).toEqual({ success: false, message: `This photo was deleted after ${PHOTO_DAYS} days.` });
        expect(res.headers['cache-control']).toBe('no-store');
        expect(await accessLogModel.countDocuments()).toBe(0);
    });

    test('a photo just over 1 MB is refused as too big', async () => {
        const { teacher, cls, sessionId } = await recording();
        at(100);
        const photo = Buffer.concat([makeJpeg(1600, 1200), Buffer.alloc(1024 * 1024)]);
        const res = await send(teacher, cls.id, sessionId, sample(90), { photo });
        expect(res.status).toBe(413);
        expect(res.body).toEqual({ success: false, message: 'That photo is too big. The limit is 1 MB.' });
        expect(await fileModel.countDocuments()).toBe(2);
    });

    test("another session's photo is not this one's", async () => {
        const mine = await recorded();
        const [photoId] = await photosOf(mine.sessionId);
        at(HOUR);
        const later = (await start(mine.teacher, mine.cls.id)).body.session.id;
        expect((await link(mine.teacher, mine.cls.id, later, photoId)).status).toBe(404);
        expect((await dropPhoto(mine.teacher, mine.cls.id, later, photoId)).status).toBe(404);
        expect(await fileModel.countDocuments()).toBe(2);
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
            photoCount: 2, photosKeptUntil: time(PHOTO_DAYS * DAY_SECONDS).toISOString(),
        });
        expect(await classRow(cls.id)).toMatchObject({ lastMoodAt: time(10 * MINUTE), lastSessionAt: time(10 * MINUTE) });
        const [listed] = (await as(teacher, request(app).get('/api/classes/teaching'))).body.classes;
        expect(listed.lastSessionAt).toBe(time(10 * MINUTE).toISOString());

        at(11 * MINUTE);
        const again = await finish(teacher, cls.id, sessionId, { note: 'Changed' });
        expect(again.status).toBe(200);
        expect(again.body.session).toEqual(res.body.session);

        const late = await send(teacher, cls.id, sessionId, sample(100));
        expect(late.status).toBe(409);
        expect(late.body.code).toBe('session_ended');
    });

    test('a session with no photos is deleted; the gap from its start stays', async () => {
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
    test('a long quiet stretch after the photos does not end it, and Stop keeps the note', async () => {
        const { teacher, cls, sessionId } = await recording();
        at(180 * MINUTE);
        expect((await list(teacher, cls.id)).body.sessions[0].state).toBe('recording');
        expect(await endStale({})).toBe(0);
        const res = await finish(teacher, cls.id, sessionId, { note: 'Midterm' });
        expect(res.body.session).toMatchObject({ endReason: 'stopped', note: 'Midterm' });
    });

    test('listing ends one past the longest session, at its last reading', async () => {
        const { teacher, cls, sessionId } = await recording();
        at(STALE_MINUTES * MINUTE);
        expect((await list(teacher, cls.id)).body.sessions[0].state).toBe('recording');
        at(STALE_MINUTES * MINUTE + 1);
        const [listed] = (await list(teacher, cls.id)).body.sessions;
        expect(listed).toMatchObject({ id: sessionId, state: 'ended', endReason: 'stale', endedAt: time(50).toISOString() });
        expect((await classRow(cls.id)).lastSessionAt).toEqual(time(50));
    });

    test('the hourly job ends them in every class and deletes the ones with no readings', async () => {
        const quiet = await recording();
        const empty = await setUp();
        at(0);
        const emptyId = (await start(empty.teacher, empty.cls.id)).body.session.id;
        at(60 * MINUTE);
        const fresh = await setUp();
        const freshId = (await start(fresh.teacher, fresh.cls.id)).body.session.id;

        at((STALE_MINUTES + 1) * MINUTE);
        expect(await endStale({})).toBe(2);
        expect(await classSessionModel.findById(quiet.sessionId).lean()).toMatchObject({
            state: 'ended', endReason: 'stale', endedAt: time(50),
        });
        expect(await classSessionModel.exists({ _id: emptyId })).toBeNull();
        expect((await classSessionModel.findById(freshId).lean()).state).toBe('recording');
    });
});

describe('who can use class sessions', () => {
    const A_PHOTO = new mongoose.Types.ObjectId();
    const everyRoute = async (user, classId, sessionId) => [
        await start(user, classId),
        await list(user, classId),
        await read(user, classId, sessionId),
        await send(user, classId, sessionId, sample(100)),
        await link(user, classId, sessionId, A_PHOTO),
        await dropPhoto(user, classId, sessionId, A_PHOTO),
        await finish(user, classId, sessionId),
        await change(user, classId, sessionId, { note: 'x' }),
        await remove(user, classId, sessionId),
    ];

    test('only faculty who accepted the current agreement', async () => {
        const { teacher, cls, sessionId } = await recording();
        const before = await classSessionModel.findById(sessionId).lean();
        for (const res of await everyRoute(await makeUser(), cls.id, sessionId)) {
            expect(res.status).toBe(404);
        }

        await teacher.updateOne({ facultyAgreementVersion: '2020-01-01' });
        for (const res of await everyRoute(teacher, cls.id, sessionId)) {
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
        expect(sessions.map(({ photoCount, photosKeptUntil }) => [photoCount, photosKeptUntil])).toEqual([
            [0, null], [2, time(PHOTO_DAYS * DAY_SECONDS).toISOString()],
        ]);

        const { session } = (await read(made.teacher, made.cls.id, made.sessionId)).body;
        expect(session).toMatchObject({ id: made.sessionId, state: 'ended', sampleCount: 2, photoCount: 2 });
        expect(session.samples).toEqual(shown(PHOTOS));
    });

    test('a session recorded as video lists and opens with all its samples, without the video', async () => {
        const made = await setUp();
        const { sessionId, samples } = await oldSession(made);
        const [listed] = (await list(made.teacher, made.cls.id)).body.sessions;
        expect(listed).toMatchObject({ id: sessionId, intervalSeconds: null, photoCount: 0, photosKeptUntil: null, sampleCount: 40 });
        expect('video' in listed).toBe(false);

        const { session } = (await read(made.teacher, made.cls.id, sessionId)).body;
        expect(session.samples).toEqual(samples.map((one) => ({ ...one, photoId: null, photoDeleted: false })));
    });

    test('the routes for video and batches are gone', async () => {
        const { teacher, cls, sessionId } = await recorded();
        expect((await as(teacher, request(app).get('/api/classes/teaching/session-ids'))).status).toBe(404);
        const batch = as(teacher, request(app).post(`${sessionUrl(cls.id, sessionId)}/samples`)).send({ samples: [] });
        expect((await batch).status).toBe(404);
    });
});

describe('changing a session', () => {
    test('only the note', async () => {
        const { teacher, cls, sessionId } = await recorded();
        const noted = await change(teacher, cls.id, sessionId, { note: '  After the quiz ' });
        expect(noted.status).toBe(200);
        expect(noted.body.session).toMatchObject({ note: 'After the quiz', photoCount: 2 });
        expect('samples' in noted.body.session).toBe(false);

        for (const body of [{}, { note: 'x'.repeat(201) }, { videoState: 'deleted' }]) {
            const res = await change(teacher, cls.id, sessionId, body);
            expect(res.status).toBe(400);
        }
        expect((await row(sessionId)).note).toBe('After the quiz');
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

    // The recorded session and the ids of its two photos.
    const withPhotos = async (session) => ({
        ...session, photos: (await row(session.sessionId)).samples.map(({ photo }) => photo),
    });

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
            [null, time(HOUR)], [null, expiry],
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
        const made = await setUp();
        const { sessionId } = await oldSession(made);
        const before = await row(sessionId);

        expect(await deleteSessionPhotos({ faculty: made.teacher._id })).toBe(0);
        expect(await expireSessionPhotos(time(365 * DAY_SECONDS))).toBe(0);
        expect(await row(sessionId)).toEqual(before);
        expect(await deleteSessions({ faculty: made.teacher._id })).toBe(1);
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
        expect((await send(made.teacher, made.cls.id, second, sample(0))).status).toBe(201);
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
