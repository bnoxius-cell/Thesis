import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../app.js';
import userModel from '../models/userModel.js';
import faceReadingModel from '../models/faceReadingModel.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
import { FACE_CONSENT_VERSION, FACE_MODEL_VERSIONS, DAILY_READING_LIMIT } from '../utils/faceCheck.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';

beforeAll(connectTestDB);
beforeEach(clearTestDB);
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});
afterAll(closeTestDB);

let seq = 0;
const makeUser = (overrides = {}) => {
    seq += 1;
    return userModel.create({ name: `Student ${seq}`, email: `student${seq}@x.com`, isAccountVerified: true, ...overrides });
};
const consenting = () => makeUser({ faceConsentAt: new Date(), faceConsentVersion: FACE_CONSENT_VERSION });
const cookieOf = (user) => `token=${jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET)}`;
const as = (user, method, path) => request(app)[method](`/api/face${path}`).set('Cookie', cookieOf(user));

const READING = Object.freeze({ tension: 42, blinkPerMin: 17.5, quality: 0.9, modelVersion: FACE_MODEL_VERSIONS[0] });
const postReading = (user, body = READING) => as(user, 'post', '/readings').send(body);
const storeReading = (user, fields = {}) => faceReadingModel.create({ user: user._id, ...READING, ...fields });
const pssOf = (user) => PSSResponse.create({ user: user._id, score: 20, responses: Array(10).fill(2) });
const whoOf = (user) => WHOResponse.create({ user: user._id, score: 60, responses: Array(5).fill(3) });
const freshUser = (user) => userModel.findById(user._id).lean();

// Only Date is faked, so the database driver's timers keep running.
const atTime = (iso) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(iso));
};

describe('signed out', () => {
    test.each([
        ['post', '/consent'],
        ['delete', '/consent'],
        ['post', '/readings'],
        ['get', '/readings'],
        ['delete', '/readings'],
        ['delete', '/readings/000000000000000000000000'],
    ])('%s %s does nothing', async (method, path) => {
        const student = await consenting();
        await storeReading(student);

        const res = await request(app)[method](`/api/face${path}`).send({ ...READING, version: FACE_CONSENT_VERSION });
        expect(res.body.success).toBe(false);
        expect(res.body).not.toHaveProperty('readings');
        expect(await faceReadingModel.countDocuments()).toBe(1);
        expect((await freshUser(student)).faceConsentAt).toBeInstanceOf(Date);
    });
});

describe('POST /api/face/consent', () => {
    test('turns the face check on, with the version, and getUserData shows when', async () => {
        const student = await makeUser();
        const res = await as(student, 'post', '/consent').send({ version: FACE_CONSENT_VERSION });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        const saved = await freshUser(student);
        expect(saved.faceConsentVersion).toBe(FACE_CONSENT_VERSION);
        expect(new Date(res.body.faceConsentAt).getTime()).toBe(saved.faceConsentAt.getTime());

        const { userData } = (await request(app).get('/api/user/data').set('Cookie', cookieOf(student))).body;
        expect(new Date(userData.faceConsentAt).getTime()).toBe(saved.faceConsentAt.getTime());
        expect(userData.faceConsentVersion).toBe(FACE_CONSENT_VERSION);
    });

    test('getUserData shows null when it is off', async () => {
        const student = await makeUser();
        const { userData } = (await request(app).get('/api/user/data').set('Cookie', cookieOf(student))).body;
        expect(userData.faceConsentAt).toBeNull();
        expect(userData.faceConsentVersion).toBeNull();
    });

    test.each([
        ['no version', {}],
        ['an old version', { version: '2020-01-01' }],
        ['a version that is not a string', { version: ['2026-12-09'] }],
    ])('refuses %s and stays off', async (_, body) => {
        const student = await makeUser();
        const res = await as(student, 'post', '/consent').send(body);

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect((await freshUser(student)).faceConsentAt).toBeNull();
    });

    test('a deleted account still signed in is unauthorized', async () => {
        const gone = await makeUser();
        await userModel.deleteOne({ _id: gone._id });

        const res = await as(gone, 'post', '/consent').send({ version: FACE_CONSENT_VERSION });
        expect(res.body).toEqual({ success: false, message: 'Unauthorized' });
        expect(await userModel.exists({ _id: gone._id })).toBeNull();
    });
});

describe('DELETE /api/face/consent', () => {
    test("turns it off and deletes all of the student's readings, nobody else's", async () => {
        const [alice, bob] = await Promise.all([consenting(), consenting()]);
        await Promise.all([storeReading(alice), storeReading(alice), storeReading(bob)]);

        const res = await as(alice, 'delete', '/consent');
        expect(res.body).toEqual({ success: true, deleted: 2 });
        const saved = await freshUser(alice);
        expect(saved.faceConsentAt).toBeNull();
        expect(saved.faceConsentVersion).toBeNull();
        expect(await faceReadingModel.countDocuments({ user: alice._id })).toBe(0);
        expect(await faceReadingModel.countDocuments({ user: bob._id })).toBe(1);
        expect((await freshUser(bob)).faceConsentAt).toBeInstanceOf(Date);
    });

    test('after turning it off, a new reading is refused until it is on again', async () => {
        const student = await consenting();
        await as(student, 'delete', '/consent');
        expect((await postReading(student)).status).toBe(403);

        await as(student, 'post', '/consent').send({ version: FACE_CONSENT_VERSION });
        expect((await postReading(student)).status).toBe(201);
    });
});

describe('POST /api/face/readings', () => {
    test('saves only the numbers and answers with them', async () => {
        const student = await consenting();
        const res = await postReading(student);

        expect(res.status).toBe(201);
        expect(res.body.reading).toMatchObject({ tension: 42, blinkPerMin: 17.5, quality: 0.9 });
        const [row] = await faceReadingModel.find({ user: student._id }).lean();
        expect(res.body.id).toBe(String(row._id));
        expect(Object.keys(row).sort()).toEqual(
            ['_id', 'user', 'tension', 'blinkPerMin', 'quality', 'modelVersion', 'checkIn', 'createdAt', 'updatedAt'].sort(),
        );
        expect(row.checkIn).toBeNull();
    });

    test('without consent nothing is saved', async () => {
        const res = await postReading(await makeUser());
        expect(res.status).toBe(403);
        expect(res.body.success).toBe(false);
        expect(await faceReadingModel.countDocuments()).toBe(0);
    });

    test('a deleted account still signed in is unauthorized and saves nothing', async () => {
        const gone = await consenting();
        await userModel.deleteOne({ _id: gone._id });

        expect((await postReading(gone)).body).toEqual({ success: false, message: 'Unauthorized' });
        expect(await faceReadingModel.countDocuments()).toBe(0);
    });

    test('accepts the edges of every range', async () => {
        const student = await consenting();
        expect((await postReading(student, { ...READING, tension: 0, blinkPerMin: 0, quality: 0 })).status).toBe(201);
        expect((await postReading(student, { ...READING, tension: 100, blinkPerMin: 80, quality: 1 })).status).toBe(201);
    });

    test.each([
        ['tension over 100', { tension: 101 }],
        ['tension below 0', { tension: -1 }],
        ['a fractional tension', { tension: 50.5 }],
        ['tension as a string', { tension: '50' }],
        ['blinks over 80', { blinkPerMin: 80.1 }],
        ['negative blinks', { blinkPerMin: -0.5 }],
        ['quality over 1', { quality: 1.01 }],
        ['quality below 0', { quality: -0.1 }],
        ['a null quality', { quality: null }],
        ['an unknown model', { modelVersion: 'mediapipe-9' }],
        ['a missing model', { modelVersion: undefined }],
    ])('refuses %s', async (_, change) => {
        const res = await postReading(await consenting(), { ...READING, ...change });
        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(await faceReadingModel.countDocuments()).toBe(0);
    });

    test.each([
        ['landmarks', { landmarks: [[0.1, 0.2, 0.3]] }],
        ['blendshapes', { blendshapes: [{ categoryName: 'browDownLeft', score: 0.4 }] }],
        ['a picture', { image: 'data:image/png;base64,AAAA' }],
        ['someone else as the owner', { user: new mongoose.Types.ObjectId().toString() }],
        ['a made-up date', { createdAt: '2020-01-01T00:00:00Z' }],
    ])('refuses a body with %s and saves nothing', async (_, extra) => {
        const res = await postReading(await consenting(), { ...READING, ...extra });
        expect(res.status).toBe(400);
        expect(await faceReadingModel.countDocuments()).toBe(0);
    });

    test('refuses a body that is not an object', async () => {
        const res = await as(await consenting(), 'post', '/readings').send([READING]);
        expect(res.status).toBe(400);
        expect(await faceReadingModel.countDocuments()).toBe(0);
    });

    test('links the reading to the check-in it followed', async () => {
        const student = await consenting();
        const [pss, who] = await Promise.all([pssOf(student), whoOf(student)]);

        expect((await postReading(student, { ...READING, checkIn: { kind: 'pss', id: String(pss._id) } })).status).toBe(201);
        expect((await postReading(student, { ...READING, checkIn: { kind: 'who', id: String(who._id) } })).status).toBe(201);
        const links = (await faceReadingModel.find({ user: student._id }).sort({ createdAt: 1, _id: 1 }).lean()).map(({ checkIn }) => checkIn);
        expect(links).toEqual([{ kind: 'pss', id: pss._id }, { kind: 'who', id: who._id }]);
    });

    test("Bob can't link Alice's check-in", async () => {
        const [alice, bob] = await Promise.all([consenting(), consenting()]);
        const pss = await pssOf(alice);

        const res = await postReading(bob, { ...READING, checkIn: { kind: 'pss', id: String(pss._id) } });
        expect(res.status).toBe(400);
        expect(await faceReadingModel.countDocuments()).toBe(0);
    });

    test.each([
        ['the wrong kind', (pss) => ({ kind: 'who', id: String(pss._id) })],
        ['an unknown kind', (pss) => ({ kind: 'dass', id: String(pss._id) })],
        ['a bad id', () => ({ kind: 'pss', id: 'not-an-id' })],
        ['an id that matches nothing', () => ({ kind: 'pss', id: new mongoose.Types.ObjectId().toString() })],
        ['an extra field', (pss) => ({ kind: 'pss', id: String(pss._id), score: 40 })],
        ['a missing kind', (pss) => ({ id: String(pss._id) })],
        ['a string', (pss) => String(pss._id)],
    ])('refuses a check-in link with %s', async (_, linkOf) => {
        const student = await consenting();
        const pss = await pssOf(student);

        const res = await postReading(student, { ...READING, checkIn: linkOf(pss) });
        expect(res.status).toBe(400);
        expect(await faceReadingModel.countDocuments()).toBe(0);
    });

    test(`at most ${DAILY_READING_LIMIT} a Manila day; the next Manila day starts fresh`, async () => {
        const student = await consenting();
        atTime('2026-12-09T23:30:00+08:00');
        await Promise.all(Array.from({ length: DAILY_READING_LIMIT }, () => storeReading(student)));

        const refused = await postReading(student);
        expect(refused.status).toBe(429);
        expect(refused.body.success).toBe(false);
        expect(await faceReadingModel.countDocuments()).toBe(DAILY_READING_LIMIT);

        atTime('2026-12-10T00:30:00+08:00');
        expect((await postReading(student)).status).toBe(201);
    });

    test('simultaneous saves never go over the daily limit', async () => {
        const student = await consenting();
        await Promise.all(Array.from({ length: DAILY_READING_LIMIT - 1 }, () => storeReading(student)));

        await Promise.all(Array.from({ length: 5 }, () => postReading(student)));
        expect(await faceReadingModel.countDocuments({ user: student._id })).toBeLessThanOrEqual(DAILY_READING_LIMIT);
    });

    test('a signed-in deleted account is unauthorized when turning the face check off', async () => {
        const student = await consenting();
        await userModel.deleteOne({ _id: student._id });
        expect((await as(student, 'delete', '/consent')).body).toEqual({ success: false, message: 'Unauthorized' });
    });

    test("another student's readings don't count toward the limit", async () => {
        const [alice, bob] = await Promise.all([consenting(), consenting()]);
        await Promise.all(Array.from({ length: DAILY_READING_LIMIT }, () => storeReading(alice)));
        expect((await postReading(bob)).status).toBe(201);
    });

    test('turned off while saving: the reading is deleted and refused', async () => {
        const student = await consenting();
        const create = faceReadingModel.create.bind(faceReadingModel);
        vi.spyOn(faceReadingModel, 'create').mockImplementation(async (doc) => {
            const saved = await create(doc);
            await as(student, 'delete', '/consent');
            return saved;
        });

        const res = await postReading(student);
        expect(res.status).toBe(403);
        expect(await faceReadingModel.countDocuments()).toBe(0);
    });
});

describe('GET /api/face/readings', () => {
    test('only the four numbers, newest first, 20 by default', async () => {
        const student = await consenting();
        const base = Date.now() - 60 * 60 * 1000;
        for (let i = 0; i < 22; i += 1) {
            atTime(new Date(base + i * 60 * 1000).toISOString());
            await storeReading(student, { tension: i });
        }
        vi.useRealTimers();

        const res = await as(student, 'get', '/readings');
        expect(res.status).toBe(200);
        expect(res.body.readings).toHaveLength(20);
        expect(res.body.readings.map(({ tension }) => tension)).toEqual(Array.from({ length: 20 }, (_, i) => 21 - i));
        res.body.readings.forEach((reading) => expect(Object.keys(reading).sort()).toEqual(['blinkPerMin', 'createdAt', 'quality', 'tension']));

        expect((await as(student, 'get', '/readings?limit=2')).body.readings.map(({ tension }) => tension)).toEqual([21, 20]);
    });

    test("Bob never sees Alice's readings", async () => {
        const [alice, bob] = await Promise.all([consenting(), consenting()]);
        await storeReading(alice);

        expect((await as(bob, 'get', '/readings')).body).toEqual({ success: true, readings: [] });
    });

    test('after turning it off there is nothing left to read', async () => {
        const student = await consenting();
        await storeReading(student);
        await as(student, 'delete', '/consent');
        expect((await as(student, 'get', '/readings')).body.readings).toEqual([]);
    });

    test.each(['0', '101', 'abc', '2.5', ''])('refuses limit=%s', async (limit) => {
        const res = await as(await consenting(), 'get', `/readings?limit=${limit}`);
        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
    });

    test('refuses a repeated limit', async () => {
        expect((await as(await consenting(), 'get', '/readings?limit=2&limit=3')).status).toBe(400);
    });
});

describe('DELETE /api/face/readings', () => {
    test("deletes all of the student's readings, keeps consent, leaves Bob's alone", async () => {
        const [alice, bob] = await Promise.all([consenting(), consenting()]);
        await Promise.all([storeReading(alice), storeReading(alice), storeReading(bob)]);

        expect((await as(alice, 'delete', '/readings')).body).toEqual({ success: true, deleted: 2 });
        expect(await faceReadingModel.countDocuments({ user: alice._id })).toBe(0);
        expect(await faceReadingModel.countDocuments({ user: bob._id })).toBe(1);
        expect((await freshUser(alice)).faceConsentAt).toBeInstanceOf(Date);
    });
});

describe('DELETE /api/face/readings/:id', () => {
    test("deletes only that reading of the student's", async () => {
        const student = await consenting();
        const [kept, gone] = await Promise.all([storeReading(student), storeReading(student)]);

        expect((await as(student, 'delete', `/readings/${gone._id}`)).body).toEqual({ success: true });
        expect((await faceReadingModel.find({ user: student._id }).lean()).map(({ _id }) => String(_id))).toEqual([String(kept._id)]);
        expect((await freshUser(student)).faceConsentAt).toBeInstanceOf(Date);
    });

    test('deletes the reading the save answered with', async () => {
        const student = await consenting();
        const { id } = (await postReading(student)).body;

        expect((await as(student, 'delete', `/readings/${id}`)).status).toBe(200);
        expect(await faceReadingModel.countDocuments()).toBe(0);
    });

    test("Bob's reading answers 404, the same as a missing one, and stays", async () => {
        const [alice, bob] = await Promise.all([consenting(), consenting()]);
        const bobs = await storeReading(bob);

        const theirs = await as(alice, 'delete', `/readings/${bobs._id}`);
        const missing = await as(alice, 'delete', `/readings/${new mongoose.Types.ObjectId()}`);
        expect(theirs.status).toBe(404);
        expect(theirs.body).toEqual(missing.body);
        expect(missing.status).toBe(404);
        expect(await faceReadingModel.exists({ _id: bobs._id })).toBeTruthy();
    });

    test('a bad id answers 404', async () => {
        const student = await consenting();
        await storeReading(student);

        const res = await as(student, 'delete', '/readings/not-an-id');
        expect(res.status).toBe(404);
        expect(res.body.success).toBe(false);
        expect(await faceReadingModel.countDocuments()).toBe(1);
    });
});
