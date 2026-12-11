import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../app.js';
import classMoodModel from '../models/classMoodModel.js';
import classMemberModel from '../models/classMemberModel.js';
import classScanModel from '../models/classScanModel.js';
import facultyClassModel from '../models/facultyClassModel.js';
import faceTemplateModel from '../models/faceTemplateModel.js';
import scanMatchModel from '../models/scanMatchModel.js';
import fileModel from '../models/fileModel.js';
import { MOOD_NOTICE_VERSION } from '../utils/classMood.js';
import { deleteAccount } from '../utils/accountDeletion.js';
import { reloadFileLimits, setFileLimitsForTests } from '../utils/fileLimits.js';
import { setFileStoreForTests } from '../utils/fileStore.js';
import { createMemoryStore } from '../utils/fileStores/memoryStore.js';
import { resetRateLimits } from '../utils/rateLimit.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import {
    as, makeUser, makeTeacher, makeClass, readyStudent, match, photoOf, faceResult, upload, scanClass,
} from './helpers/classScans.js';

const HOUR_MS = 60 * 60 * 1000;
const NO_CLASS = { success: false, message: 'Class not found.' };
const NO_READING = { success: false, message: 'Reading not found.' };
const COUNTS = { relaxed: 8, neutral: 6, tense: 4, unsure: 2 };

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
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

const moodsUrl = (classId) => `/api/classes/teaching/${classId}/moods`;
const save = (user, classId, overrides = {}) => as(user, request(app).post(moodsUrl(classId))).send({
    noticeConfirmed: true,
    noticeVersion: MOOD_NOTICE_VERSION,
    moment: 'during',
    note: 'Quiz 2',
    counts: COUNTS,
    engineVersion: 'face-api-1.7.15-mood-1',
    ...overrides,
});
const list = (user, classId) => as(user, request(app).get(moodsUrl(classId)));
const read = (user, classId, moodId) => as(user, request(app).get(`${moodsUrl(classId)}/${moodId}`));
const remove = (user, classId, moodId) => as(user, request(app).delete(`${moodsUrl(classId)}/${moodId}`));

const setUp = async () => {
    const teacher = await makeTeacher();
    return { teacher, cls: await makeClass(teacher) };
};

// A reading written straight to the database, past the gap and the rate limit.
const insertMood = (teacher, classId) => classMoodModel.create({
    class: classId, faculty: teacher._id, moment: 'other', counts: COUNTS, noticeVersion: 'x', engineVersion: 'x',
});

const expectGap = (res, since) => {
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ success: false, code: 'mode_gap' });
    expect(res.body.availableAt).toBe(new Date(since.getTime() + 12 * HOUR_MS).toISOString());
};

describe('saving a class mood', () => {
    test('keeps the totals and nothing about any student', async () => {
        const { teacher, cls } = await setUp();
        await save(teacher, cls.id, { moment: 'before' });
        const res = await save(teacher, cls.id, { note: '  Quiz 2 ' });
        expect(res.status).toBe(201);
        expect(res.body.mood).toMatchObject({ moment: 'during', note: 'Quiz 2', counts: COUNTS, total: 20 });

        const row = await classMoodModel.findById(res.body.mood.id).lean();
        expect(Object.keys(row).sort()).toEqual([
            '__v', '_id', 'class', 'counts', 'createdAt', 'engineVersion', 'faculty', 'moment', 'note',
            'noticeVersion', 'updatedAt',
        ]);
        expect(row).toMatchObject({
            counts: COUNTS, noticeVersion: MOOD_NOTICE_VERSION, engineVersion: 'face-api-1.7.15-mood-1',
        });
        const listed = (await list(teacher, cls.id)).body.moods;
        expect(listed).toHaveLength(2);
        expect(listed[0]).toEqual(res.body.mood);
        expect((await read(teacher, cls.id, res.body.mood.id)).body.mood).toEqual(res.body.mood);
        expect((await facultyClassModel.findById(cls.id).lean()).lastMoodAt).toEqual(row.createdAt);
    });

    test('the note is optional', async () => {
        const { teacher, cls } = await setUp();
        const res = await save(teacher, cls.id, { note: undefined });
        expect(res.status).toBe(201);
        expect(res.body.mood.note).toBe('');
    });

    test('needs one readable face and takes at most 100', async () => {
        const { teacher, cls } = await setUp();
        const few = await save(teacher, cls.id, { counts: { relaxed: 0, neutral: 0, tense: 0, unsure: 30 } });
        expect(few.status).toBe(400);
        expect(few.body.message).toBe('No face could be read well enough to keep a result.');
        expect((await save(teacher, cls.id, { counts: { relaxed: 50, neutral: 30, tense: 20, unsure: 1 } })).status).toBe(400);
        expect(await classMoodModel.countDocuments()).toBe(0);

        expect((await save(teacher, cls.id, { counts: { relaxed: 4, neutral: 3, tense: 3, unsure: 0 } })).status).toBe(201);
        expect((await save(teacher, cls.id, { counts: { relaxed: 50, neutral: 30, tense: 20, unsure: 0 } })).status).toBe(201);
    });

    test.each([
        ['a negative count', { ...COUNTS, unsure: -1 }],
        ['a part of a face', { ...COUNTS, unsure: 2.5 }],
        ['a count as text', { ...COUNTS, unsure: '2' }],
        ['a missing key', { relaxed: 8, neutral: 6, tense: 4 }],
        ['an extra key', { ...COUNTS, happy: 1 }],
        ['a different key', { relaxed: 8, neutral: 6, tense: 4, happy: 1 }],
        ['a list', [8, 6, 4, 2]],
        ['no counts', null],
    ])('refuses %s', async (_, counts) => {
        const { teacher, cls } = await setUp();
        expect((await save(teacher, cls.id, { counts })).status).toBe(400);
        expect(await classMoodModel.countDocuments()).toBe(0);
    });

    test.each([
        ['no notice confirmation', { noticeConfirmed: undefined }],
        ['an unconfirmed notice', { noticeConfirmed: false }],
        ['the confirmation as text', { noticeConfirmed: 'true' }],
        ['an old notice version', { noticeVersion: '2026-01-01' }],
        ['an unknown moment', { moment: 'lunch' }],
        ['a long note', { note: 'x'.repeat(81) }],
        ["a note that isn't text", { note: 5 }],
        ['a bad engine version', { engineVersion: 'a b' }],
        ['no engine version', { engineVersion: undefined }],
    ])('refuses %s', async (_, overrides) => {
        const { teacher, cls } = await setUp();
        expect((await save(teacher, cls.id, overrides)).status).toBe(400);
        expect(await classMoodModel.countDocuments()).toBe(0);
    });

    test('allows 5 saves a minute', async () => {
        const { teacher, cls } = await setUp();
        for (let i = 0; i < 5; i += 1) expect((await save(teacher, cls.id)).status).toBe(201);
        expect((await save(teacher, cls.id)).status).toBe(429);
        expect(await classMoodModel.countDocuments()).toBe(5);
    });
});

describe('who can use class moods', () => {
    const everyRoute = async (user, classId, moodId) => [
        await save(user, classId),
        await list(user, classId),
        await read(user, classId, moodId),
        await remove(user, classId, moodId),
    ];

    test('only faculty who accepted the current agreement', async () => {
        const { teacher, cls } = await setUp();
        const moodId = (await save(teacher, cls.id)).body.mood.id;
        for (const res of await everyRoute(await makeUser(), cls.id, moodId)) expect(res.status).toBe(404);

        await teacher.updateOne({ facultyAgreementVersion: '2020-01-01' });
        for (const res of await everyRoute(teacher, cls.id, moodId)) {
            expect(res.status).toBe(403);
            expect(res.body.code).toBe('needs_agreement');
        }
        expect(await classMoodModel.countDocuments()).toBe(1);
    });

    test("teacher A can't create, list, read or delete in teacher B's class", async () => {
        const a = await makeTeacher();
        const { teacher: b, cls } = await setUp();
        const moodId = (await save(b, cls.id)).body.mood.id;
        const [created, listed, got, removed] = await everyRoute(a, cls.id, moodId);
        for (const res of [created, listed, got, removed]) expect(res.status).toBe(404);
        expect(created.body).toEqual(NO_CLASS);
        expect(listed.body).toEqual(NO_CLASS);
        expect(got.body).toEqual(NO_READING);
        expect(removed.body).toEqual(NO_READING);
        expect(await classMoodModel.countDocuments()).toBe(1);
    });

    test("a malformed id or another class's reading answers 404; the teacher's own is deleted", async () => {
        const { teacher, cls } = await setUp();
        const other = await makeClass(teacher, 'IT 302');
        const moodId = (await save(teacher, cls.id)).body.mood.id;
        for (const [classId, id] of [[cls.id, 'nope'], [cls.id, new mongoose.Types.ObjectId()], [other.id, moodId]]) {
            expect((await read(teacher, classId, id)).body).toEqual(NO_READING);
            expect((await remove(teacher, classId, id)).status).toBe(404);
        }
        expect((await list(teacher, 'nope')).body).toEqual(NO_CLASS);
        expect((await remove(teacher, cls.id, moodId)).status).toBe(200);
        expect((await list(teacher, cls.id)).body.moods).toEqual([]);
    });
});

describe('the gap between class scans and class moods', () => {
    test('a class scan blocks a mood for 12 hours, even once deleted', async () => {
        const { teacher, cls } = await setUp();
        await readyStudent(cls, 1);
        expect((await scanClass(teacher, cls, [1])).status).toBe(201);
        const { createdAt, _id } = await classScanModel.findOne().lean();
        expect((await facultyClassModel.findById(cls.id).lean()).lastScanAt).toEqual(createdAt);

        expectGap(await save(teacher, cls.id), createdAt);
        expect((await as(teacher, request(app).delete(`/api/classes/teaching/${cls.id}/scans/${_id}`))).status).toBe(200);
        expectGap(await save(teacher, cls.id), createdAt);
        expect(await classMoodModel.countDocuments()).toBe(0);

        vi.setSystemTime(createdAt.getTime() + 12 * HOUR_MS + 60 * 1000);
        expect((await save(teacher, cls.id)).status).toBe(201);
    });

    test('a mood blocks matching and saving a scan', async () => {
        const { teacher, cls } = await setUp();
        await readyStudent(cls, 1);
        const matched = await match(teacher, cls.id, [photoOf(1, 0)]);
        expect(matched.status).toBe(200);
        // Matching alone saves nothing, so it doesn't start the gap.
        expect((await save(teacher, cls.id)).status).toBe(201);
        const { createdAt } = await classMoodModel.findOne().lean();

        expectGap(await match(teacher, cls.id, [photoOf(1, 0)]), createdAt);
        expect(await scanMatchModel.countDocuments()).toBe(1);
        const results = matched.body.matches.map(({ face }) => faceResult(face));
        expectGap(await upload(teacher, cls.id, { matchToken: matched.body.matchToken, results }), createdAt);
        expect(await classScanModel.countDocuments()).toBe(0);
        expect(await fileModel.countDocuments()).toBe(0);
        expect(store.size()).toBe(0);

        // Moods next to moods stay allowed.
        expect((await save(teacher, cls.id)).status).toBe(201);
    });

    test('scans next to scans stay allowed', async () => {
        const { teacher, cls } = await setUp();
        await readyStudent(cls, 1);
        expect((await scanClass(teacher, cls, [1])).status).toBe(201);
        expect((await scanClass(teacher, cls, [1])).status).toBe(201);
    });

    // A class with a match token ready to upload as a scan.
    const readyToSave = async () => {
        const { teacher, cls } = await setUp();
        await readyStudent(cls, 1);
        const { body } = await match(teacher, cls.id, [photoOf(1, 0)]);
        const results = body.matches.map(({ face }) => faceResult(face));
        return { teacher, cls, scan: { matchToken: body.matchToken, results } };
    };

    test('a mood and a scan saved at the same moment keep only one', async () => {
        const { teacher, cls, scan } = await readyToSave();
        const statuses = (await Promise.all([save(teacher, cls.id), upload(teacher, cls.id, scan)])).map((res) => res.status);
        expect(statuses.sort()).toEqual([201, 409]);
        expect(await classMoodModel.countDocuments() + await classScanModel.countDocuments()).toBe(1);
    });

    // The other mode is saved after the early check passed, just before this save claims the class.
    const saveJustBeforeClaim = (field) => {
        const claim = facultyClassModel.findOneAndUpdate.bind(facultyClassModel);
        vi.spyOn(facultyClassModel, 'findOneAndUpdate').mockImplementationOnce((...args) => ({
            lean: async () => {
                await facultyClassModel.updateMany({}, { $set: { [field]: new Date() } });
                return claim(...args).lean();
            },
        }));
    };

    test('a scan saved mid mood save refuses the mood', async () => {
        const { teacher, cls } = await setUp();
        saveJustBeforeClaim('lastScanAt');
        const res = await save(teacher, cls.id);
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('mode_gap');
        expect(await classMoodModel.countDocuments()).toBe(0);
    });

    test('a mood saved mid scan save refuses the scan and gives the token back', async () => {
        const { teacher, cls, scan } = await readyToSave();
        saveJustBeforeClaim('lastMoodAt');
        const res = await upload(teacher, cls.id, scan);
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('mode_gap');
        expect(await classScanModel.countDocuments()).toBe(0);
        expect((await scanMatchModel.findOne().lean()).usedAt).toBeNull();
    });

    test("one class's gap doesn't block the teacher's other class", async () => {
        const { teacher, cls, scan } = await readyToSave();
        const other = await makeClass(teacher, 'IT 302');
        expect((await upload(teacher, cls.id, scan)).status).toBe(201);
        expect((await save(teacher, other.id)).status).toBe(201);
    });

    test('the class list says when each was last saved', async () => {
        const { teacher, cls } = await setUp();
        expect(cls).toMatchObject({ lastMoodAt: null, lastScanAt: null });
        await save(teacher, cls.id);
        const { createdAt } = await classMoodModel.findOne().lean();
        const [row] = (await as(teacher, request(app).get('/api/classes/teaching'))).body.classes;
        expect(row).toMatchObject({ lastMoodAt: createdAt.toISOString(), lastScanAt: null });
    });
});

describe('deleting', () => {
    test('a class deleted while a mood is saving leaves no reading', async () => {
        const { teacher, cls } = await setUp();
        const create = classMoodModel.create.bind(classMoodModel);
        vi.spyOn(classMoodModel, 'create').mockImplementationOnce(async (fields) => {
            const mood = await create(fields);
            await facultyClassModel.deleteOne({ _id: cls.id });
            return mood;
        });
        const res = await save(teacher, cls.id);
        expect(res.status).toBe(404);
        expect(res.body).toEqual(NO_CLASS);
        expect(await classMoodModel.countDocuments()).toBe(0);
    });

    test('a class takes its moods, scans, photos and memberships; other classes keep theirs', async () => {
        const { teacher, cls } = await setUp();
        const other = await makeClass(teacher, 'IT 302');
        await readyStudent(cls, 1);
        await scanClass(teacher, cls, [1]);
        await insertMood(teacher, cls.id);
        await insertMood(teacher, other.id);

        expect((await as(teacher, request(app).delete(`/api/classes/teaching/${cls.id}`))).status).toBe(200);
        expect((await classMoodModel.find().lean()).map((row) => String(row.class))).toEqual([other.id]);
        expect(await classScanModel.countDocuments()).toBe(0);
        expect(await classMemberModel.countDocuments()).toBe(0);
        expect(store.size()).toBe(0);
    });

    test("a student's account leaves the moods alone; the teacher's takes them", async () => {
        const { teacher, cls } = await setUp();
        const student = await readyStudent(cls, 1);
        await save(teacher, cls.id);
        // A reading whose class is already gone still goes with the account.
        await insertMood(teacher, new mongoose.Types.ObjectId());
        const before = await classMoodModel.find().sort({ _id: 1 }).lean();

        await deleteAccount(student._id);
        expect(await faceTemplateModel.countDocuments()).toBe(0);
        expect(await classMoodModel.find().sort({ _id: 1 }).lean()).toEqual(before);

        await deleteAccount(teacher._id);
        expect(await classMoodModel.countDocuments()).toBe(0);
    });
});
