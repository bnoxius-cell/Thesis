import faceReadingModel from '../models/faceReadingModel.js';
import classMemberModel from '../models/classMemberModel.js';
import sharedReportModel from '../models/sharedReportModel.js';
import accessLogModel from '../models/accessLogModel.js';
import notificationModel from '../models/notificationModel.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
import { REPORT_DAYS, USUAL_LOOKBACK, buildFaceReport } from '../utils/faceReport.js';
import { REPORT_VISIBLE_DAYS, sharesClass } from '../utils/sharedReports.js';
import { notify } from '../utils/notify.js';
import { hit } from '../utils/rateLimit.js';
import { isId, serverError } from '../utils/httpErrors.js';
import { TEACHER_FIELDS, fail, studentRefusal, visibleToStudents } from './classController.js';

// The personal face check report and sending it to a teacher (plan 44, batch R1). A student only ever
// reads and takes back their own; a teacher (behind requireFaculty) only ever finds reports sent to them,
// and every open is logged. Anything else answers 404, the same as a report that doesn't exist.

const DAY_MS = 24 * 60 * 60 * 1000;
const SEND_RATE = { limit: 5, windowMs: DAY_MS };
const NO_TEACHER = 'Teacher not found.';
const NO_REPORT = 'Report not found.';
const READING_FIELDS = 'tension blinkPerMin createdAt';

// The student's readings for a report ending `now`, newest first: the window, plus the few before it
// that its first comparisons need.
const readingsFor = async (studentId, now) => {
    const from = new Date(now.getTime() - REPORT_DAYS * DAY_MS);
    const newestFirst = { createdAt: -1, _id: -1 };
    const [inWindow, before] = await Promise.all([
        faceReadingModel.find({ user: studentId, createdAt: { $gte: from, $lte: now } }).sort(newestFirst).select(READING_FIELDS).lean(),
        faceReadingModel.find({ user: studentId, createdAt: { $lt: from } }).sort(newestFirst).limit(USUAL_LOOKBACK).select(READING_FIELDS).lean(),
    ]);
    return [...inWindow, ...before];
};

const latestCheckIn = async (model, studentId) => {
    const row = await model.findOne({ user: studentId }).sort({ createdAt: -1 }).select('score createdAt').lean();
    return row ? { score: row.score, at: row.createdAt } : null;
};

const reportFor = async (studentId, { includeCheckIns, now }) => {
    const [readings, pss, who] = await Promise.all([
        readingsFor(studentId, now),
        includeCheckIns ? latestCheckIn(PSSResponse, studentId) : null,
        includeCheckIns ? latestCheckIn(WHOResponse, studentId) : null,
    ]);
    return buildFaceReport(readings, { now, checkIns: includeCheckIns ? { pss, who } : null });
};

// The teachers the student can send to: faculty who own a class the student is in, once each, with the
// names of those classes. A teacher who is no longer faculty isn't listed (their classes are hidden).
const recipientsOf = async (studentId) => {
    const rows = await classMemberModel.find({ student: studentId })
        .sort({ createdAt: 1 })
        .populate({ path: 'class', select: 'name faculty', populate: { path: 'faculty', select: TEACHER_FIELDS } })
        .lean();
    const byTeacher = new Map();
    rows.filter((row) => visibleToStudents(row.class)).forEach(({ class: row }) => {
        const id = String(row.faculty._id);
        const teacher = byTeacher.get(id) ?? { id, name: row.faculty.name, classNames: [] };
        teacher.classNames.push(row.name);
        byTeacher.set(id, teacher);
    });
    return [...byTeacher.values()].map(({ classNames, ...teacher }) => ({ ...teacher, className: classNames.join(', ') }));
};

const reportLink = (reportId) => `/teaching/reports/${reportId}`;

const sentRow = (report, teacherName) => ({
    id: String(report._id),
    teacherName,
    sentAt: report.sentAt,
    expiresAt: report.expiresAt,
});

const stillVisible = (now) => ({ expiresAt: { $gt: now } });

// GET /api/face/reports/preview?includeCheckIns=true: the student's own report as it would be sent now.
export const previewReport = async (req, res) => {
    try {
        const report = await reportFor(req.userId, { includeCheckIns: req.query.includeCheckIns === 'true', now: new Date() });
        res.set('Cache-Control', 'no-store');
        res.json({ success: true, report });
    } catch (error) {
        serverError(res, 'Loading a face check report failed', error);
    }
};

// GET /api/face/reports/recipients: [{ id, name, className }].
export const listRecipients = async (req, res) => {
    try {
        res.json({ success: true, recipients: await recipientsOf(req.userId) });
    } catch (error) {
        serverError(res, 'Loading your teachers failed', error);
    }
};

// POST /api/face/reports { facultyId, includeCheckIns, adult: true }: freezes the report and sends it to one
// of the student's teachers. Check-in scores go only when includeCheckIns is exactly true. The teacher's
// notification names no numbers.
export const sendReport = async (req, res) => {
    const { facultyId, includeCheckIns, adult } = req.body ?? {};
    if (adult !== true) return fail(res, 400, "Tick that you're 18 or older to send a report.");
    if (!isId(facultyId)) return fail(res, 404, NO_TEACHER);
    try {
        const refusal = await studentRefusal(req.userId);
        if (refusal) return fail(res, refusal.status, refusal.message);
        const recipient = (await recipientsOf(req.userId)).find(({ id }) => id === facultyId);
        if (!recipient) return fail(res, 404, NO_TEACHER);
        const now = new Date();
        const snapshot = await reportFor(req.userId, { includeCheckIns: includeCheckIns === true, now });
        if (!snapshot.count) return fail(res, 400, `You have no face checks from the last ${REPORT_DAYS} days to send.`);
        // Counted only once everything else passed, so a mistake doesn't use up a send.
        if (!hit(`face-report:${req.userId}`, SEND_RATE).ok) {
            return fail(res, 429, `That's ${SEND_RATE.limit} reports today. Try again tomorrow.`);
        }

        const report = await sharedReportModel.create({
            student: req.userId,
            faculty: facultyId,
            snapshot,
            sentAt: now,
            expiresAt: new Date(now.getTime() + REPORT_VISIBLE_DAYS * DAY_MS),
        });
        // Left the class while this was sending: its cascade may have run before the report landed.
        if (!(await sharesClass(req.userId, facultyId))) {
            await sharedReportModel.deleteOne({ _id: report._id });
            return fail(res, 404, NO_TEACHER);
        }
        await notify({
            recipients: [facultyId],
            sender: req.userId,
            type: 'face_report',
            title: 'Face check report',
            message: 'A student sent you a face check report.',
            link: reportLink(report._id),
        });
        res.status(201).json({ success: true, sent: sentRow(report, recipient.name) });
    } catch (error) {
        serverError(res, 'Sending a face check report failed', error);
    }
};

// GET /api/face/reports/sent: the reports the student sent that their teachers can still see, newest first.
export const listSent = async (req, res) => {
    try {
        const rows = await sharedReportModel.find({ student: req.userId, ...stillVisible(new Date()) })
            .sort({ sentAt: -1 })
            .select('faculty sentAt expiresAt')
            .populate('faculty', 'name')
            .lean();
        const sent = rows.filter(({ faculty }) => faculty).map((row) => sentRow(row, row.faculty.name));
        res.json({ success: true, sent });
    } catch (error) {
        serverError(res, 'Loading the reports you sent failed', error);
    }
};

// DELETE /api/face/reports/sent/:id: takes a report back. The snapshot and the teacher's notification go.
export const takeBack = async (req, res) => {
    if (!isId(req.params.id)) return fail(res, 404, NO_REPORT);
    try {
        const report = await sharedReportModel.findOneAndDelete({ _id: req.params.id, student: req.userId }).select('faculty').lean();
        if (!report) return fail(res, 404, NO_REPORT);
        await notificationModel.deleteMany({ recipient: report.faculty, type: 'face_report', link: reportLink(report._id) });
        res.json({ success: true });
    } catch (error) {
        serverError(res, 'Taking back a report failed', error);
    }
};

// ---- Faculty (behind requireFaculty): reports sent to them. ----

// GET /api/classes/faculty/reports: who sent what and when, newest first. No numbers, so it isn't logged.
export const listReceived = async (req, res) => {
    try {
        const rows = await sharedReportModel.find({ faculty: req.faculty._id, ...stillVisible(new Date()) })
            .sort({ sentAt: -1 })
            .select('student sentAt expiresAt viewedAt')
            .populate('student', 'name')
            .lean();
        const reports = rows.filter(({ student }) => student).map((row) => ({
            id: String(row._id),
            studentName: row.student.name,
            sentAt: row.sentAt,
            expiresAt: row.expiresAt,
            viewedAt: row.viewedAt,
        }));
        res.json({ success: true, reports });
    } catch (error) {
        serverError(res, 'Loading reports sent to you failed', error);
    }
};

// GET /api/classes/faculty/reports/:id: one report sent to this teacher, logged before it's answered.
export const getReceived = async (req, res) => {
    if (!isId(req.params.id)) return fail(res, 404, NO_REPORT);
    try {
        const now = new Date();
        const report = await sharedReportModel.findOne({ _id: req.params.id, faculty: req.faculty._id, ...stillVisible(now) })
            .populate('student', 'name')
            .lean();
        if (!report?.student) return fail(res, 404, NO_REPORT);
        await accessLogModel.create({
            actor: req.faculty._id, actorRole: 'faculty', action: 'sharedReport', report: report._id, subjects: [report.student._id],
        });
        await sharedReportModel.updateOne({ _id: report._id, viewedAt: null }, { $set: { viewedAt: now } });
        res.json({
            success: true,
            report: {
                id: String(report._id),
                studentName: report.student.name,
                sentAt: report.sentAt,
                expiresAt: report.expiresAt,
                snapshot: report.snapshot,
            },
        });
    } catch (error) {
        serverError(res, 'Loading a report sent to you failed', error);
    }
};
