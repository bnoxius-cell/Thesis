import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import userModel from '../models/userModel.js';
import classScanModel from '../models/classScanModel.js';
import classScanResultModel from '../models/classScanResultModel.js';
import accessLogModel from '../models/accessLogModel.js';
import fileModel from '../models/fileModel.js';
import { compareToUsualInClass } from '../utils/classScan.js';
import { deleteAccount } from '../utils/accountDeletion.js';
import { reloadFileLimits, setFileLimitsForTests } from '../utils/fileLimits.js';
import { setFileStoreForTests } from '../utils/fileStore.js';
import { createMemoryStore } from '../utils/fileStores/memoryStore.js';
import { resetRateLimits } from '../utils/rateLimit.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import {
    as, makeUser, makeTeacher, makeAdmin, makeClass, readyStudent, optIn, scanClass,
    deleteClassMidUpload,
} from './helpers/classScans.js';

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
    vi.restoreAllMocks();
});

const teaching = (classId, rest = '') => `/api/classes/teaching/${classId}/scans${rest}`;
const getReport = (user, classId, scanId) => as(user, request(app).get(teaching(classId, `/${scanId}`)));
const photoLink = (user, classId, scanId) => as(user, request(app).post(teaching(classId, `/${scanId}/photo-link`)));
const adminReport = (user, scanId) => as(user, request(app).get(`/api/admin/class-scans/${scanId}`));
const adminPhotoLink = (user, scanId) => as(user, request(app).post(`/api/admin/class-scans/${scanId}/photo-link`));
const myResults = (student, classId) => as(student, request(app).get(`/api/classes/mine/${classId}/results`));

// Saves a scan and answers its id.
const saveScan = async (teacher, cls, seeds, options) => {
    const res = await scanClass(teacher, cls, seeds, options);
    expect(res.status).toBe(201);
    return res.body.report.id;
};

const photoOfScan = async (scanId) => (await classScanModel.findById(scanId).lean()).photo;
const logRows = () => accessLogModel.find().sort({ at: 1 }).lean();

// A class with ana (seed 1) and ben (seed 2) ready, cy (seed 3) a member who never opted in, and a scan of
// all three plus a stranger.
const scannedClass = async () => {
    const teacher = await makeTeacher();
    const cls = await makeClass(teacher);
    const ana = await readyStudent(cls, 1);
    const ben = await readyStudent(cls, 2);
    const cy = await makeUser();
    await as(cy, request(app).post('/api/classes/join')).send({ code: cls.joinCode });
    const scanId = await saveScan(teacher, cls, [1, 2, 3], { strangers: 1 });
    return { teacher, cls, ana, ben, cy, scanId };
};

describe('the scan report', () => {
    test('rows only for matched students, nothing about anyone else, and every open is logged', async () => {
        const { teacher, cls, ana, ben, cy, scanId } = await scannedClass();
        const res = await getReport(teacher, cls.id, scanId);
        expect(res.status).toBe(200);
        expect(res.headers['cache-control']).toBe('no-store');
        const { report } = res.body;
        expect(report).toMatchObject({ id: scanId, moment: 'before', note: 'Quiz 2', facesMatched: 2 });
        expect(report.rows.map(({ studentId }) => studentId).sort()).toEqual([String(ana._id), String(ben._id)].sort());
        expect(Object.keys(report.rows[0]).sort()).toEqual(['band', 'name', 'studentId', 'tension', 'unsureReason', 'usual']);
        const text = JSON.stringify(res.body);
        expect(text).not.toContain(String(cy._id));
        expect(text).not.toMatch(/descriptor|storageId|memory:/i);

        await getReport(teacher, cls.id, scanId);
        const rows = await logRows();
        expect(rows).toHaveLength(2);
        expect(rows[0]).toMatchObject({ actorRole: 'faculty', action: 'scan' });
        expect(String(rows[0].actor)).toBe(String(teacher._id));
        expect(String(rows[0].scan)).toBe(scanId);
        expect(rows[0].subjects.map(String).sort()).toEqual([String(ana._id), String(ben._id)].sort());
    });

    test('a photo link is one short-lived link, logged', async () => {
        const { teacher, cls, ana, ben, scanId } = await scannedClass();
        const res = await photoLink(teacher, cls.id, scanId);
        expect(res.status).toBe(200);
        expect(Object.keys(res.body.link).sort()).toEqual(['expiresAt', 'url']);
        expect(new Date(res.body.link.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(60 * 1000);
        const [row] = await logRows();
        expect(row).toMatchObject({ actorRole: 'faculty', action: 'photo' });
        expect(row.subjects.map(String).sort()).toEqual([String(ana._id), String(ben._id)].sort());
    });

    test('another teacher, a student and a teacher whose access was removed get 404 and nothing is logged', async () => {
        const { teacher, cls, ana, scanId } = await scannedClass();
        const teacherB = await makeTeacher();
        await makeClass(teacherB);
        for (const caller of [teacherB, ana]) {
            expect((await getReport(caller, cls.id, scanId)).status).toBe(404);
            expect((await photoLink(caller, cls.id, scanId)).status).toBe(404);
            expect((await adminReport(caller, scanId)).status).toBe(404);
        }
        await userModel.updateOne({ _id: teacher._id }, { isFaculty: false });
        expect((await getReport(teacher, cls.id, scanId)).status).toBe(404);
        expect((await photoLink(teacher, cls.id, scanId)).status).toBe(404);
        expect(await accessLogModel.countDocuments()).toBe(0);
    });

    test('a scan id from another class or a malformed one answers 404', async () => {
        const { teacher, cls, scanId } = await scannedClass();
        const other = await makeClass(teacher, 'IT 302');
        expect((await getReport(teacher, other.id, scanId)).status).toBe(404);
        expect((await getReport(teacher, cls.id, 'nope')).status).toBe(404);
    });

    test('an admin can open any report and photo, logged as an admin read', async () => {
        const { scanId } = await scannedClass();
        const admin = await makeAdmin();
        const report = await adminReport(admin, scanId);
        expect(report.status).toBe(200);
        expect(report.body.report.rows).toHaveLength(2);
        expect((await adminPhotoLink(admin, scanId)).status).toBe(200);
        const rows = await logRows();
        expect(rows.map(({ actorRole, action }) => [actorRole, action])).toEqual([['admin', 'scan'], ['admin', 'photo']]);
        expect(rows.every(({ actor }) => String(actor) === String(admin._id))).toBe(true);

        const list = await as(admin, request(app).get('/api/admin/class-scans'));
        expect(list.body.scans).toHaveLength(1);
        expect(list.body.scans[0]).toMatchObject({ id: scanId, className: 'IT 301', facesMatched: 2 });
        const log = await as(admin, request(app).get('/api/admin/access-log?limit=1'));
        expect(log.body.entries).toHaveLength(1);
        expect(log.body.entries[0]).toMatchObject({ actorRole: 'admin', action: 'photo', actor: { id: String(admin._id) } });
        expect(log.body.entries[0].subjects).toHaveLength(2);
    });

    test("the teacher's list: newest first, with counts per band", async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        await readyStudent(cls, 1);
        await readyStudent(cls, 2);
        const first = await saveScan(teacher, cls, [1, 2], { resultFor: (face) => ({ tension: face === 0 ? 10 : 50 }) });
        const second = await saveScan(teacher, cls, [1], { moment: 'after', resultFor: () => ({ luma: 5 }) });
        const res = await as(teacher, request(app).get(teaching(cls.id)));
        expect(res.body.scans.map(({ id }) => id)).toEqual([second, first]);
        expect(res.body.scans[1].counts).toEqual({ relaxed: 1, neutral: 0, tense: 1, unsure: 0 });
        expect(res.body.scans[0]).toMatchObject({ moment: 'after', counts: { relaxed: 0, neutral: 0, tense: 0, unsure: 1 } });
        expect(res.body.scans[0].photoKeptUntil).toBeTruthy();
        expect((await as(await makeTeacher(), request(app).get(teaching(cls.id)))).status).toBe(404);
    });
});

describe('compared with the usual', () => {
    test('needs three readable earlier scans, uses the last five, band 10', () => {
        expect(compareToUsualInClass(50, [30, 30])).toBeNull();
        expect(compareToUsualInClass(50, [30, null, 30])).toBeNull();
        expect(compareToUsualInClass(null, [30, 30, 30])).toBeNull();
        expect(compareToUsualInClass(41, [30, 30, 30])).toEqual({ kind: 'more-tense', usual: 30, difference: 11 });
        expect(compareToUsualInClass(40, [30, 30, 30]).kind).toBe('usual');
        expect(compareToUsualInClass(19, [30, 30, 30]).kind).toBe('more-relaxed');
        // The sixth-newest doesn't count.
        expect(compareToUsualInClass(30, [30, 30, 30, 30, 30, 90]).usual).toBe(30);
    });

    test("the report and the student's own results compare with their earlier scans in the class", async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        const ana = await readyStudent(cls, 1);
        const ben = await readyStudent(cls, 2);
        for (let i = 0; i < 3; i += 1) await saveScan(teacher, cls, [1], { resultFor: () => ({ tension: 30 }) });
        const latest = await saveScan(teacher, cls, [1, 2], { resultFor: (face) => ({ tension: face === 0 ? 50 : 30 }) });

        const report = (await getReport(teacher, cls.id, latest)).body.report;
        const usualOf = new Map(report.rows.map(({ studentId, usual }) => [studentId, usual]));
        expect(usualOf.get(String(ana._id))).toEqual({ kind: 'more-tense', usual: 30, difference: 20 });
        expect(usualOf.get(String(ben._id))).toBeNull();

        const mine = await myResults(ana, cls.id);
        expect(mine.status).toBe(200);
        expect(mine.body.results).toHaveLength(4);
        expect(mine.body.results[0]).toMatchObject({ scanId: latest, moment: 'before', note: 'Quiz 2', band: 'tense', usual: { kind: 'more-tense' } });
        expect(mine.body.results[0].photoKeptUntil).toBeTruthy();
        expect(mine.body.results[3].usual).toBeNull();
        expect(Object.keys(mine.body.results[0]).sort()).toEqual(['band', 'date', 'moment', 'note', 'photoKeptUntil', 'scanId', 'usual']);
        expect((await myResults(ben, cls.id)).body.results).toHaveLength(1);
    });

    test("a student only sees results for classes they're in", async () => {
        const { cls, cy } = await scannedClass();
        expect((await myResults(cy, cls.id)).body.results).toEqual([]);
        expect((await myResults(await makeUser(), cls.id)).status).toBe(404);
        expect((await myResults(cy, 'nope')).status).toBe(404);
    });
});

describe('deleting', () => {
    test('a teacher deletes a scan: scan, results and photo go, the access log stays', async () => {
        const { teacher, cls, scanId } = await scannedClass();
        await getReport(teacher, cls.id, scanId);
        expect((await as(await makeTeacher(), request(app).delete(teaching(cls.id, `/${scanId}`)))).status).toBe(404);
        const res = await as(teacher, request(app).delete(teaching(cls.id, `/${scanId}`)));
        expect(res.body).toEqual({ success: true });
        expect(await classScanModel.countDocuments()).toBe(0);
        expect(await classScanResultModel.countDocuments()).toBe(0);
        expect(await fileModel.countDocuments()).toBe(0);
        expect(store.size()).toBe(0);
        expect(await accessLogModel.countDocuments()).toBe(1);
    });

    test('deleting a class takes its scans, results and photos', async () => {
        const { teacher, cls } = await scannedClass();
        await as(teacher, request(app).delete(`/api/classes/teaching/${cls.id}`));
        expect(await classScanModel.countDocuments()).toBe(0);
        expect(await classScanResultModel.countDocuments()).toBe(0);
        expect(store.size()).toBe(0);
    });

    test('a class deleted while the photo is uploading leaves no scan, results or file behind', async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        await readyStudent(cls, 1);
        const deleted = deleteClassMidUpload({ store, classId: cls.id, model: classScanModel, savedAt: 'exists' });
        const res = await scanClass(teacher, cls, [1]);
        await deleted();
        expect(res.status).toBe(409);
        expect(await classScanModel.countDocuments()).toBe(0);
        expect(await classScanResultModel.countDocuments()).toBe(0);
        expect(await fileModel.countDocuments()).toBe(0);
        expect(store.size()).toBe(0);
    });

    test('un-enrolling deletes every photo the student is in and their rows; the others keep theirs', async () => {
        const teacher = await makeTeacher();
        const one = await makeClass(teacher);
        const two = await makeClass(teacher, 'IT 302');
        const ana = await readyStudent(one, 1);
        const ben = await readyStudent(one, 2);
        await as(ana, request(app).post('/api/classes/join')).send({ code: two.joinCode });
        await optIn(ana, two.id);
        const both = await saveScan(teacher, one, [1, 2]);
        const bensOnly = await saveScan(teacher, one, [2]);
        const inTwo = await saveScan(teacher, two, [1]);
        await getReport(teacher, one.id, both);

        expect((await as(ana, request(app).delete('/api/classes/enrol'))).status).toBe(200);
        expect(await photoOfScan(both)).toBeNull();
        expect(await photoOfScan(inTwo)).toBeNull();
        expect(await photoOfScan(bensOnly)).not.toBeNull();
        expect((await classScanModel.findById(both).lean()).photoDeletedAt).toBeInstanceOf(Date);
        expect(await classScanResultModel.countDocuments({ student: ana._id })).toBe(0);
        expect(await classScanResultModel.countDocuments({ student: ben._id })).toBe(2);
        expect(await fileModel.countDocuments()).toBe(1);
        expect(store.size()).toBe(1);
        const [logged] = await logRows();
        expect(logged.subjects.map(String)).toEqual([String(ben._id)]);
        // The photo is gone for the teacher too.
        expect((await photoLink(teacher, one.id, both)).status).toBe(410);
    });

    test("opting out of one class only takes that class's photos and rows", async () => {
        const teacher = await makeTeacher();
        const one = await makeClass(teacher);
        const two = await makeClass(teacher, 'IT 302');
        const ana = await readyStudent(one, 1);
        await as(ana, request(app).post('/api/classes/join')).send({ code: two.joinCode });
        await optIn(ana, two.id);
        const inOne = await saveScan(teacher, one, [1]);
        const inTwo = await saveScan(teacher, two, [1]);

        await optIn(ana, one.id, false);
        expect(await photoOfScan(inOne)).toBeNull();
        expect(await photoOfScan(inTwo)).not.toBeNull();
        expect(await classScanResultModel.countDocuments({ student: ana._id })).toBe(1);

        // Leaving the other class does the same there.
        await as(ana, request(app).delete(`/api/classes/mine/${two.id}`));
        expect(await photoOfScan(inTwo)).toBeNull();
        expect(await classScanResultModel.countDocuments()).toBe(0);
    });

    test("deleting a student's account takes their photos and rows; a teacher's, their scans; the log loses both", async () => {
        const { teacher, cls, ana, ben, scanId } = await scannedClass();
        const bensOnly = await saveScan(teacher, cls, [2]);
        await getReport(teacher, cls.id, scanId);

        await deleteAccount(ana._id);
        expect(await photoOfScan(scanId)).toBeNull();
        expect(await photoOfScan(bensOnly)).not.toBeNull();
        expect(await classScanResultModel.countDocuments({ student: ana._id })).toBe(0);
        expect(await classScanResultModel.countDocuments({ student: ben._id })).toBe(2);
        expect((await logRows())[0].subjects.map(String)).toEqual([String(ben._id)]);

        await deleteAccount(teacher._id);
        expect(await classScanModel.countDocuments()).toBe(0);
        expect(await classScanResultModel.countDocuments()).toBe(0);
        expect(store.size()).toBe(0);
        const [logged] = await logRows();
        expect(logged.actor).toBeNull();
        expect(logged.subjects.map(String)).toEqual([String(ben._id)]);
    });
});
