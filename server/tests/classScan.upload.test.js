import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import http from 'node:http';
import app from '../app.js';
import classMemberModel from '../models/classMemberModel.js';
import scanMatchModel from '../models/scanMatchModel.js';
import classScanModel from '../models/classScanModel.js';
import classScanResultModel from '../models/classScanResultModel.js';
import fileModel from '../models/fileModel.js';
import userModel from '../models/userModel.js';
import {
    MIN_READ_PX, MIN_DETECT, MAX_YAW, MIN_LUMA, MIN_TOP_EXPRESSION, PHOTO_DAYS, UNSURE_REASONS, USUAL_BAND, SCANS_FOR_USUAL,
    bandFor, scanResultsFrom,
} from '../utils/classScan.js';
import { USUAL_BAND as CLIENT_USUAL_BAND, READINGS_FOR_USUAL } from '@/features/facecheck/engine/faceSignal.js';
import { MAX_SCAN_PHOTO_BYTES } from '../utils/classScanUpload.js';
import { reloadFileLimits, setFileLimitsForTests } from '../utils/fileLimits.js';
import { setFileStoreForTests } from '../utils/fileStore.js';
import { createMemoryStore } from '../utils/fileStores/memoryStore.js';
import { resetRateLimits } from '../utils/rateLimit.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { makePng, makeJpeg } from './helpers/fileFixtures.js';
import {
    cookieOf, makeTeacher, makeClass, readyStudent, optIn, match, photoOf, stranger, faceResult, upload, scanClass,
} from './helpers/classScans.js';

let store;
let server;
let port;

beforeAll(async () => {
    await connectTestDB();
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => { server.once('listening', resolve); });
    port = server.address().port;
});
afterAll(async () => {
    reloadFileLimits();
    await new Promise((resolve) => { server.close(resolve); });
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
    vi.restoreAllMocks();
});

const DAY_MS = 24 * 60 * 60 * 1000;

// A request written by hand, for what supertest can't send: a declared body that never arrives. The
// request is dropped once the answer is in.
const rawPost = (path, user, headers) => new Promise((resolve, reject) => {
    const req = http.request({
        host: '127.0.0.1', port, path, method: 'POST', headers: { cookie: cookieOf(user), 'content-type': 'multipart/form-data; boundary=x', ...headers },
    }, (res) => {
        let raw = '';
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => {
            resolve({ status: res.statusCode, body: JSON.parse(raw) });
            req.destroy();
        });
    });
    req.on('error', reject);
    req.write('--x\r\n');
});

// Nothing was saved: no scan, no result, no file row and no stored object.
const expectNothingSaved = async () => {
    expect(await classScanModel.countDocuments()).toBe(0);
    expect(await classScanResultModel.countDocuments()).toBe(0);
    expect(await fileModel.countDocuments()).toBe(0);
    expect(store.size()).toBe(0);
};

// A class with two ready students (seeds 1 and 2) and a fresh match of them plus a stranger.
const matchedClass = async () => {
    const teacher = await makeTeacher();
    const cls = await makeClass(teacher);
    const students = [await readyStudent(cls, 1), await readyStudent(cls, 2)];
    const matched = await match(teacher, cls.id, [photoOf(1, 0), photoOf(2, 1), stranger(9, 2)]);
    expect(matched.body.matches).toHaveLength(2);
    const results = matched.body.matches.map(({ face }) => faceResult(face));
    return { teacher, cls, students, token: matched.body.matchToken, results };
};

describe('band rules', () => {
    const readable = (tension) => faceResult(0, { tension });

    test('tension edges: 19 relaxed, 20 neutral, 44 neutral, 45 tense', () => {
        expect([19, 20, 44, 45].map((tension) => bandFor(readable(tension)).band)).toEqual(['relaxed', 'neutral', 'neutral', 'tense']);
        expect(bandFor(readable(45))).toEqual({ band: 'tense', unsureReason: null, tension: 45 });
    });

    test('each unsure reason gives unsure with that reason and no tension', () => {
        const cases = {
            small_face: { faceWidth: MIN_READ_PX - 1 },
            low_score: { detectScore: MIN_DETECT - 0.01 },
            turned: { yaw: -(MAX_YAW + 1) },
            dark: { luma: MIN_LUMA - 1 },
            unclear: { topExpressionProbability: MIN_TOP_EXPRESSION - 0.01 },
        };
        expect(Object.keys(cases)).toEqual([...UNSURE_REASONS]);
        for (const [reason, change] of Object.entries(cases)) {
            expect(bandFor(faceResult(0, { tension: 60, ...change }))).toEqual({ band: 'unsure', unsureReason: reason, tension: null });
        }
        // Exactly at each limit still reads.
        const atLimits = { faceWidth: MIN_READ_PX, detectScore: MIN_DETECT, yaw: MAX_YAW, luma: MIN_LUMA, topExpressionProbability: MIN_TOP_EXPRESSION };
        expect(bandFor(faceResult(0, atLimits)).band).toBe('neutral');
    });

    test("the usual band matches the personal face check's", () => {
        expect(USUAL_BAND).toBe(CLIENT_USUAL_BAND);
        expect(SCANS_FOR_USUAL).toBe(READINGS_FOR_USUAL);
    });

    test('results must cover every matched face once, with known fields in range', () => {
        const matches = [{ face: 0, student: 'ana' }, { face: 3, student: 'ben' }];
        expect(scanResultsFrom([faceResult(3), faceResult(0)], matches).results.map(({ student }) => student)).toEqual(['ben', 'ana']);
        const bad = [
            'nope', [faceResult(0)], [faceResult(0), faceResult(0)], [faceResult(0), faceResult(2)],
            [faceResult(0), { ...faceResult(3), picture: 'x' }], [faceResult(0), faceResult(3, { tension: 20.5 })],
            [faceResult(0), faceResult(3, { luma: 300 })], [faceResult(0), faceResult(3, { yaw: Number.NaN })],
            [faceResult(0), { ...faceResult(3), face: '3' }],
        ];
        for (const list of bad) expect(scanResultsFrom(list, matches).error, JSON.stringify(list)).toBeTruthy();
    });
});

describe('saving a scan', () => {
    test('happy path: a scan row, a result row per match with server bands, and the photo stored for the scan', async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        const [ana, ben] = [await readyStudent(cls, 1), await readyStudent(cls, 2)];
        const before = Date.now();
        const res = await scanClass(teacher, cls, [1, 2], {
            strangers: 2,
            note: '  Quiz 2  ',
            resultFor: (face) => (face === 0 ? { tension: 50 } : { faceWidth: 60 }),
        });
        expect(res.status).toBe(201);
        expect(res.body.photoSaved).toBe(true);
        expect(JSON.stringify(res.body)).not.toMatch(/descriptor/i);

        const scan = await classScanModel.findOne().lean();
        expect(scan).toMatchObject({ moment: 'before', note: 'Quiz 2', facesMatched: 2, photoDeletedAt: null });
        expect(String(scan.class)).toBe(cls.id);
        expect(String(scan.faculty)).toBe(String(teacher._id));
        expect(scan.photoExpiresAt.getTime() - before).toBeGreaterThanOrEqual(PHOTO_DAYS * DAY_MS);

        const file = await fileModel.findById(scan.photo).lean();
        expect(file).toMatchObject({ scope: 'classScan', state: 'ready', mimeType: 'image/jpeg', width: 1600, height: 1200 });
        expect(String(file.scan)).toBe(String(scan._id));
        expect(String(file.owner)).toBe(String(teacher._id));
        expect(store.size()).toBe(1);
        expect((await userModel.findById(teacher._id).lean()).storageUsedBytes).toBe(file.bytes);

        const rows = await classScanResultModel.find().lean();
        expect(rows).toHaveLength(2);
        const byStudent = new Map(rows.map((row) => [String(row.student), row]));
        expect(byStudent.get(String(ana._id))).toMatchObject({ band: 'tense', tension: 50, unsureReason: null });
        expect(byStudent.get(String(ben._id))).toMatchObject({ band: 'unsure', tension: null, unsureReason: 'small_face', faceWidth: 60 });
        expect(res.body.report.rows.map(({ name, band }) => [name, band])).toEqual([[ana.name, 'tense'], [ben.name, 'unsure']]);
        expect(res.body.report.counts).toEqual({ relaxed: 0, neutral: 0, tense: 1, unsure: 1 });
        expect((await scanMatchModel.findOne().lean()).usedAt).toBeInstanceOf(Date);
    });

    test('a token is single-use, even with two uploads at once', async () => {
        const { teacher, cls, token, results } = await matchedClass();
        const [one, two] = await Promise.all([0, 1].map(() => upload(teacher, cls.id, { matchToken: token, results })));
        expect([one.status, two.status].sort()).toEqual([201, 409]);
        expect(await classScanModel.countDocuments()).toBe(1);
        expect(store.size()).toBe(1);

        const again = await upload(teacher, cls.id, { matchToken: token, results });
        expect(again.status).toBe(409);
        expect(again.body.code).toBe('scan_again');
        expect(await classScanModel.countDocuments()).toBe(1);
    });

    test('bad uploads are refused and nothing is stored', async () => {
        const { teacher, cls, token, results } = await matchedClass();
        const otherTeacher = await makeTeacher();
        const otherClass = await makeClass(otherTeacher, 'IT 302');
        await readyStudent(otherClass, 5);
        const othersToken = (await match(otherTeacher, otherClass.id, [photoOf(5, 0)])).body.matchToken;
        const expiredToken = (await match(teacher, cls.id, [photoOf(1, 0)])).body.matchToken;
        await scanMatchModel.updateOne({ token: expiredToken }, { expiresAt: new Date(Date.now() - 1000) });
        // Slips under the length check, so multer stops it.
        const justOver = Buffer.concat([makeJpeg(1600, 1200), Buffer.alloc(MAX_SCAN_PHOTO_BYTES)]);

        const cases = [
            ['no token', {}, 400],
            ['malformed token', { matchToken: 'abc' }, 400],
            ["another teacher's token", { matchToken: othersToken, results: [] }, 409],
            ['expired token', { matchToken: expiredToken, results: [faceResult(0)] }, 409],
            ['face not in the token', { matchToken: token, results: [results[0], faceResult(2)] }, 400],
            ['duplicate face', { matchToken: token, results: [results[0], results[0]] }, 400],
            ['a matched face left out', { matchToken: token, results: [results[0]] }, 400],
            ['unreadable results', { matchToken: token, results: '{nope' }, 400],
            ['no moment', { matchToken: token, results, moment: 'during' }, 400],
            ['note too long', { matchToken: token, results, note: 'x'.repeat(81) }, 400],
            ['a PNG', { matchToken: token, results, photo: makePng(1600, 1200) }, 400],
            ['a JPEG over 2560 px', { matchToken: token, results, photo: makeJpeg(2561, 1200) }, 400],
            ['no photo', { matchToken: token, results, photo: null }, 400],
            ['a file just over 2 MB', { matchToken: token, results, photo: justOver }, 400],
        ];
        for (const [label, body, status] of cases) {
            resetRateLimits();
            const res = await upload(teacher, cls.id, body);
            expect(res.status, label).toBe(status);
            expect(res.body.success, label).toBe(false);
        }
        await expectNothingSaved();
        // The refusals didn't use the token up.
        resetRateLimits();
        expect((await upload(teacher, cls.id, { matchToken: token, results })).status).toBe(201);
    });

    test('a 3 MB upload is refused before its body is read', async () => {
        const { teacher, cls } = await matchedClass();
        const res = await rawPost(`/api/classes/teaching/${cls.id}/scans`, teacher, { 'content-length': String(3 * 1024 * 1024) });
        expect(res.status).toBe(413);
        expect(res.body.message).toBe('That photo is too big. The limit is 2 MB.');
        await expectNothingSaved();
    });

    test("another teacher's class, a student and a malformed id answer 404", async () => {
        const { teacher, cls, token, results, students } = await matchedClass();
        expect((await upload(await makeTeacher(), cls.id, { matchToken: token, results })).status).toBe(404);
        expect((await upload(students[0], cls.id, { matchToken: token, results })).status).toBe(404);
        expect((await upload(teacher, 'nope', { matchToken: token, results })).status).toBe(404);
        await expectNothingSaved();
    });

    test('the 6th save in a minute is refused', async () => {
        const { teacher, cls } = await matchedClass();
        for (let i = 0; i < 5; i += 1) expect((await upload(teacher, cls.id, {})).status).toBe(400);
        expect((await upload(teacher, cls.id, {})).status).toBe(429);
    });

    test('a student who withdraws between match and upload: 409 saying why, nothing stored', async () => {
        const { teacher, cls, token, results, students } = await matchedClass();
        await optIn(students[1], cls.id, false);
        const res = await upload(teacher, cls.id, { matchToken: token, results });
        expect(res.status).toBe(409);
        expect(res.body).toMatchObject({ code: 'scan_again', message: "Someone's choice changed. Scan again." });
        expect(await scanMatchModel.countDocuments()).toBe(0);
        await expectNothingSaved();
    });

    test('a token that matched nobody is refused and nothing is stored', async () => {
        const { teacher, cls } = await matchedClass();
        // The match route no longer issues these; an older one could still be in the collection.
        const { token } = await scanMatchModel.create({
            token: 'b'.repeat(64), faculty: teacher._id, class: cls.id, faceCount: 1, matches: [],
            expiresAt: new Date(Date.now() + 60 * 1000),
        });
        const res = await upload(teacher, cls.id, { matchToken: token, results: [] });
        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(await scanMatchModel.exists({ token })).toBeNull();
        await expectNothingSaved();
    });

    test('a lapsed consent the token still names: 409, the token is gone, nothing stored', async () => {
        const { teacher, cls, token, results, students } = await matchedClass();
        await classMemberModel.updateOne({ student: students[0]._id }, { scanOptInVersion: '2000-01-01' });
        const res = await upload(teacher, cls.id, { matchToken: token, results });
        expect(res.status).toBe(409);
        expect(res.body.message).toBe("Someone's choice changed. Scan again.");
        expect(await scanMatchModel.countDocuments()).toBe(0);
        await expectNothingSaved();
    });

    test('a store failure gives the token back and leaves nothing behind', async () => {
        const { teacher, cls, token, results } = await matchedClass();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        store.failNext('put');
        const failed = await upload(teacher, cls.id, { matchToken: token, results });
        expect(failed.status).toBe(502);
        await expectNothingSaved();
        expect((await scanMatchModel.findOne().lean()).usedAt).toBeNull();
        expect((await userModel.findById(teacher._id).lean()).storageUsedBytes ?? 0).toBe(0);
        expect((await upload(teacher, cls.id, { matchToken: token, results })).status).toBe(201);
    });

    test('with files off the results are saved without a photo, and the answer says so', async () => {
        const { teacher, cls, token, results } = await matchedClass();
        setFileLimitsForTests({ availability: { on: false, store: null, reason: 'disabled' } });
        const res = await upload(teacher, cls.id, { matchToken: token, results });
        expect(res.status).toBe(201);
        expect(res.body.photoSaved).toBe(false);
        expect(res.body.message).toMatch(/photo wasn't kept/);
        expect(await classScanModel.findOne().lean()).toMatchObject({ photo: null, photoExpiresAt: null });
        expect(await classScanResultModel.countDocuments()).toBe(2);
        expect(store.size()).toBe(0);
    });
});
