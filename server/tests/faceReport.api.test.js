import { describe, test, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import userModel from '../models/userModel.js';
import faceReadingModel from '../models/faceReadingModel.js';
import sharedReportModel from '../models/sharedReportModel.js';
import accessLogModel from '../models/accessLogModel.js';
import notificationModel from '../models/notificationModel.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
import { REPORT_VISIBLE_DAYS, forgetOrphanReportNotices } from '../utils/sharedReports.js';
import { deleteAccount } from '../utils/accountDeletion.js';
import { resetRateLimits } from '../utils/rateLimit.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { as, makeUser, makeTeacher, makeAdmin, makeClass, readyStudent, scanClass } from './helpers/classScans.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(async () => {
    await clearTestDB();
    resetRateLimits();
});

const DAY_MS = 24 * 60 * 60 * 1000;

const preview = (student, query = '') => as(student, request(app).get(`/api/face/reports/preview${query}`));
const recipients = (student) => as(student, request(app).get('/api/face/reports/recipients'));
const send = (student, body) => as(student, request(app).post('/api/face/reports')).send(body);
const sent = (student) => as(student, request(app).get('/api/face/reports/sent'));
const takeBack = (student, id) => as(student, request(app).delete(`/api/face/reports/sent/${id}`));
const received = (teacher) => as(teacher, request(app).get('/api/classes/faculty/reports'));
const openReport = (user, id) => as(user, request(app).get(`/api/classes/faculty/reports/${id}`));
const join = (student, cls) => as(student, request(app).post('/api/classes/join')).send({ code: cls.joinCode });

// Face readings straight into the collection, so their dates can be set: `days` ago each, newest first.
const addReadings = (student, days, tension = 30) => faceReadingModel.collection.insertMany(days.map((daysAgo) => ({
    user: student._id,
    tension,
    blinkPerMin: 15,
    quality: 0.9,
    modelVersion: 'face-api-v1',
    checkIn: null,
    createdAt: new Date(Date.now() - daysAgo * DAY_MS),
    updatedAt: new Date(),
})));

// A teacher with a class, and a student in it with three readings this month.
const setup = async () => {
    const teacher = await makeTeacher();
    const cls = await makeClass(teacher);
    const student = await makeUser();
    expect((await join(student, cls)).status).toBe(200);
    await addReadings(student, [1, 2, 3]);
    return { teacher, cls, student };
};

const sendTo = (student, teacher, extra = {}) => send(student, { facultyId: String(teacher._id), adult: true, ...extra });

// Sends a report and answers its id.
const sendReport = async (student, teacher, extra) => {
    const res = await sendTo(student, teacher, extra);
    expect(res.status).toBe(201);
    return res.body.sent.id;
};

describe('the student report preview', () => {
    test('their own readings from the last 30 days, without check-ins unless asked', async () => {
        const { student } = await setup();
        const other = await makeUser();
        await addReadings(other, [0], 90);
        await addReadings(student, [40]);
        await PSSResponse.create({ user: student._id, score: 22, responses: Array(10).fill(2) });

        const plain = await preview(student);
        expect(plain.status).toBe(200);
        expect(plain.headers['cache-control']).toBe('no-store');
        expect(plain.body.report).toMatchObject({ count: 3, median: 30, trend: 'steady', checkIns: null });

        const withScores = await preview(student, '?includeCheckIns=true');
        expect(withScores.body.report.checkIns).toMatchObject({ pss: { score: 22 }, who: null });
    });
});

describe('who a student can send to', () => {
    test('teachers of their classes, once each, never a teacher who is no longer faculty', async () => {
        const { teacher, cls, student } = await setup();
        const second = await makeClass(teacher, 'IT 302');
        await join(student, second);
        const formerTeacher = await makeTeacher();
        await join(student, await makeClass(formerTeacher, 'Old class'));
        await userModel.updateOne({ _id: formerTeacher._id }, { isFaculty: false });
        await makeClass(await makeTeacher(), 'Not their class');

        const res = await recipients(student);
        expect(res.status).toBe(200);
        expect(res.body.recipients).toEqual([
            { id: String(teacher._id), name: teacher.name, className: `${cls.name}, IT 302` },
        ]);
    });
});

describe('sending a report', () => {
    test('to a teacher they share no class with, or a made-up id → 404 and nothing saved', async () => {
        const { student } = await setup();
        const stranger = await makeTeacher();
        await makeClass(stranger);
        expect((await sendTo(student, stranger)).status).toBe(404);
        expect((await send(student, { facultyId: 'nope', adult: true })).status).toBe(404);
        expect((await sendTo(student, student)).status).toBe(404);
        expect(await sharedReportModel.countDocuments()).toBe(0);
    });

    test.each([
        ['missing', {}],
        ['false', { adult: false }],
        ['a string', { adult: 'true' }],
    ])('without the 18+ tick (%s) → 400', async (_, body) => {
        const { teacher, student } = await setup();
        const res = await send(student, { facultyId: String(teacher._id), ...body });
        expect(res.status).toBe(400);
        expect(await sharedReportModel.countDocuments()).toBe(0);
    });

    test('with no readings this month → 400', async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        const student = await makeUser();
        await join(student, cls);
        await addReadings(student, [45]);
        expect((await sendTo(student, teacher)).status).toBe(400);
    });

    test('freezes a snapshot, visible 30 days, and tells the teacher without any numbers', async () => {
        const { teacher, student } = await setup();
        await PSSResponse.create({ user: student._id, score: 22, responses: Array(10).fill(2) });
        const res = await sendTo(student, teacher);
        expect(res.status).toBe(201);
        expect(res.body.sent).toMatchObject({ teacherName: teacher.name });

        const report = await sharedReportModel.findById(res.body.sent.id).lean();
        expect(String(report.student)).toBe(String(student._id));
        expect(report.snapshot.count).toBe(3);
        expect(report.snapshot.checkIns).toBeNull();
        expect(report.expiresAt - report.sentAt).toBe(REPORT_VISIBLE_DAYS * DAY_MS);

        // Later readings don't change what was sent.
        await addReadings(student, [0], 95);
        expect((await sharedReportModel.findById(res.body.sent.id).lean()).snapshot.count).toBe(3);

        const notes = await notificationModel.find({ recipient: teacher._id }).lean();
        expect(notes).toHaveLength(1);
        expect(notes[0]).toMatchObject({ type: 'face_report', message: 'A student sent you a face check report.' });
        expect(`${notes[0].title} ${notes[0].message}`).not.toMatch(/\d/);
    });

    test('check-in scores go only when includeCheckIns is exactly true', async () => {
        const { teacher, student } = await setup();
        await PSSResponse.create({ user: student._id, score: 22, responses: Array(10).fill(2) });
        await WHOResponse.create({ user: student._id, score: 60, responses: Array(5).fill(3) });
        await sendReport(student, teacher, { includeCheckIns: 'true' });
        const withScores = await sendReport(student, teacher, { includeCheckIns: true });
        const rows = await sharedReportModel.find().sort({ sentAt: 1, _id: 1 }).lean();
        expect(rows[0].snapshot.checkIns).toBeNull();
        const asked = rows.find(({ _id }) => String(_id) === withScores);
        expect(asked.snapshot.checkIns).toMatchObject({ pss: { score: 22 }, who: { score: 60 } });
    });

    test('at most 5 a day', async () => {
        const { teacher, student } = await setup();
        for (let count = 0; count < 5; count += 1) await sendReport(student, teacher);
        expect((await sendTo(student, teacher)).status).toBe(429);
        expect(await sharedReportModel.countDocuments()).toBe(5);
    });

    test('the student lists what they sent', async () => {
        const { teacher, student } = await setup();
        const id = await sendReport(student, teacher);
        const res = await sent(student);
        expect(res.status).toBe(200);
        expect(res.body.sent).toHaveLength(1);
        expect(Object.keys(res.body.sent[0]).sort()).toEqual(['expiresAt', 'id', 'sentAt', 'teacherName']);
        expect(res.body.sent[0]).toMatchObject({ id, teacherName: teacher.name });
        expect((await sent(await makeUser())).body.sent).toEqual([]);
    });
});

describe('the teacher reading a report', () => {
    test('lists names and dates only; opening one is logged and marks it viewed', async () => {
        const { teacher, student } = await setup();
        const id = await sendReport(student, teacher);

        const list = await received(teacher);
        expect(list.status).toBe(200);
        expect(Object.keys(list.body.reports[0]).sort()).toEqual(['expiresAt', 'id', 'sentAt', 'studentName', 'viewedAt']);
        expect(list.body.reports[0]).toMatchObject({ id, studentName: student.name, viewedAt: null });
        expect(await accessLogModel.countDocuments()).toBe(0);

        const res = await openReport(teacher, id);
        expect(res.status).toBe(200);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.body.report).toMatchObject({ id, studentName: student.name, snapshot: { count: 3 } });
        await openReport(teacher, id);

        const log = await accessLogModel.find().lean();
        expect(log).toHaveLength(2);
        expect(log[0]).toMatchObject({ actorRole: 'faculty', action: 'sharedReport', class: null, scan: null });
        expect(String(log[0].actor)).toBe(String(teacher._id));
        expect(String(log[0].report)).toBe(id);
        expect(log[0].subjects.map(String)).toEqual([String(student._id)]);
        expect((await sharedReportModel.findById(id).lean()).viewedAt).toBeInstanceOf(Date);
    });

    test('another teacher, the student, an admin and a teacher whose access was removed get 404, unlogged', async () => {
        const { teacher, student } = await setup();
        const id = await sendReport(student, teacher);
        const otherTeacher = await makeTeacher();
        expect((await openReport(otherTeacher, id)).status).toBe(404);
        expect((await received(otherTeacher)).body.reports).toEqual([]);
        expect((await openReport(student, id)).status).toBe(404);
        expect((await openReport(await makeAdmin(), id)).status).toBe(404);
        expect((await openReport(teacher, 'not-an-id')).status).toBe(404);

        await userModel.updateOne({ _id: teacher._id }, { isFaculty: false });
        expect((await openReport(teacher, id)).status).toBe(404);
        expect((await received(teacher)).status).toBe(404);
        expect(await accessLogModel.countDocuments()).toBe(0);
        // Nothing is deleted: access given back shows it again.
        await userModel.updateOne({ _id: teacher._id }, { isFaculty: true });
        expect((await openReport(teacher, id)).status).toBe(200);
    });

    test('an expired report is neither listed nor opened', async () => {
        const { teacher, student } = await setup();
        const id = await sendReport(student, teacher);
        await sharedReportModel.updateOne({ _id: id }, { expiresAt: new Date(Date.now() - 1000) });
        expect((await openReport(teacher, id)).status).toBe(404);
        expect((await received(teacher)).body.reports).toEqual([]);
        expect((await sent(student)).body.sent).toEqual([]);
    });

    test("the hourly sweep clears the notifications of reports that expired, and only those", async () => {
        const { teacher, student } = await setup();
        const expired = await sendReport(student, teacher);
        const kept = await sendReport(student, teacher);
        // What the TTL index does once expiresAt passes.
        await sharedReportModel.deleteOne({ _id: expired });

        expect(await forgetOrphanReportNotices()).toBe(1);
        const notes = await notificationModel.find({ type: 'face_report' }).lean();
        expect(notes.map(({ link }) => link)).toEqual([`/teaching/reports/${kept}`]);
        expect(await forgetOrphanReportNotices()).toBe(0);
    });

    test('the admin access log names the report', async () => {
        const { teacher, student } = await setup();
        const id = await sendReport(student, teacher);
        await openReport(teacher, id);
        const res = await as(await makeAdmin(), request(app).get('/api/admin/access-log'));
        expect(res.status).toBe(200);
        expect(res.body.entries[0]).toMatchObject({ action: 'sharedReport', reportId: id, classId: null, scanId: null });
    });
});

describe('taking a report back', () => {
    test('deletes the snapshot and the notification; the teacher gets 404 after', async () => {
        const { teacher, student } = await setup();
        const id = await sendReport(student, teacher);
        await openReport(teacher, id);

        expect((await takeBack(await makeUser(), id)).status).toBe(404);
        expect((await takeBack(teacher, id)).status).toBe(404);
        expect((await takeBack(student, id)).status).toBe(200);

        expect(await sharedReportModel.countDocuments()).toBe(0);
        expect(await notificationModel.countDocuments({ type: 'face_report' })).toBe(0);
        expect((await openReport(teacher, id)).status).toBe(404);
        expect((await takeBack(student, id)).status).toBe(404);
        // The log of the earlier open stays.
        expect(await accessLogModel.countDocuments({ report: id })).toBe(1);
    });
});

describe('when the student and teacher stop sharing a class', () => {
    const faceReportNotices = (teacher) => notificationModel.countDocuments({ recipient: teacher._id, type: 'face_report' });

    test('leaving the class takes back reports and their notifications to its teacher, unless another of their classes is shared', async () => {
        const { teacher, cls, student } = await setup();
        const second = await makeClass(teacher, 'IT 302');
        await join(student, second);
        await sendReport(student, teacher);

        await as(student, request(app).delete(`/api/classes/mine/${cls.id}`));
        expect(await sharedReportModel.countDocuments()).toBe(1);
        expect(await faceReportNotices(teacher)).toBe(1);
        await as(student, request(app).delete(`/api/classes/mine/${second.id}`));
        expect(await sharedReportModel.countDocuments()).toBe(0);
        expect(await faceReportNotices(teacher)).toBe(0);
    });

    test('the teacher removing the student takes them back', async () => {
        const { teacher, cls, student } = await setup();
        const otherStudent = await makeUser();
        await join(otherStudent, cls);
        await addReadings(otherStudent, [1]);
        await sendReport(student, teacher);
        await sendReport(otherStudent, teacher);

        const res = await as(teacher, request(app).delete(`/api/classes/teaching/${cls.id}/members/${student._id}`));
        expect(res.status).toBe(200);
        const left = await sharedReportModel.find().lean();
        expect(left.map(({ student: id }) => String(id))).toEqual([String(otherStudent._id)]);
        const notes = await notificationModel.find({ recipient: teacher._id, type: 'face_report' }).lean();
        expect(notes.map(({ link }) => link)).toEqual([`/teaching/reports/${left[0]._id}`]);
    });

    test('deleting the class takes them back', async () => {
        const { teacher, cls, student } = await setup();
        await sendReport(student, teacher);
        expect((await as(teacher, request(app).delete(`/api/classes/teaching/${cls.id}`))).status).toBe(200);
        expect(await sharedReportModel.countDocuments()).toBe(0);
        expect(await faceReportNotices(teacher)).toBe(0);
    });
});

describe('deleting accounts', () => {
    test("the student's: their reports and their id in the log go", async () => {
        const { teacher, student } = await setup();
        const id = await sendReport(student, teacher);
        await openReport(teacher, id);
        await deleteAccount(student._id);
        expect(await sharedReportModel.countDocuments()).toBe(0);
        expect(await notificationModel.countDocuments({ type: 'face_report' })).toBe(0);
        const [row] = await accessLogModel.find().lean();
        expect(row.subjects).toEqual([]);
    });

    test("the teacher's: reports sent to them go; the log stays without them", async () => {
        const { teacher, student } = await setup();
        const id = await sendReport(student, teacher);
        await openReport(teacher, id);
        await deleteAccount(teacher._id);
        expect(await sharedReportModel.countDocuments()).toBe(0);
        expect((await sent(student)).body.sent).toEqual([]);
        const [row] = await accessLogModel.find().lean();
        expect(row.actor).toBeNull();
    });
});

describe('class scans and sent reports stay apart', () => {
    test("un-enrolling from class scans keeps the student's id on sent report log rows", async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        const student = await readyStudent(cls, 1);
        await addReadings(student, [1]);
        expect((await scanClass(teacher, cls, [1])).status).toBe(201);
        const id = await sendReport(student, teacher);
        await openReport(teacher, id);

        expect((await as(student, request(app).delete('/api/classes/enrol'))).status).toBe(200);
        const row = await accessLogModel.findOne({ action: 'sharedReport' }).lean();
        expect(row.subjects.map(String)).toEqual([String(student._id)]);
        expect(await sharedReportModel.countDocuments()).toBe(1);
    });
});
