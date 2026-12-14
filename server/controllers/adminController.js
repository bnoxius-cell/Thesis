import { overview, RANGES } from '../utils/adminStats.js';
import { overviewCsv } from '../utils/adminCsv.js';
import { listAdmins, setAdmin } from '../utils/adminRoles.js';
import { listFaculty, setFaculty } from '../utils/facultyRoles.js';
import { validateEmail } from '../utils/validators.js';
import { hit } from '../utils/rateLimit.js';
import { isId, serverError } from '../utils/httpErrors.js';
import classScanModel from '../models/classScanModel.js';
import accessLogModel from '../models/accessLogModel.js';
import { scanSummaries, sendScanPhotoLink, sendScanReport } from '../utils/classScanReports.js';

const rangeOf = ({ range = '12w' }) => (typeof range === 'string' && Object.hasOwn(RANGES, range) ? range : null);
const pickRange = (res) => res.status(400).json({ success: false, message: 'Pick a range.' });

// Only reached through requireAdmin (see adminRoutes.js).
export const getOverview = async (req, res) => {
    const range = rangeOf(req.query);
    if (!range) return pickRange(res);
    try {
        res.json({ success: true, ...(await overview({ range })) });
    } catch (error) {
        serverError(res, 'Loading the admin overview failed', error);
    }
};

// GET /api/admin/overview/csv?range=12w|26w: the weekly rows of the same overview, as a file.
export const getOverviewCsv = async (req, res) => {
    const range = rangeOf(req.query);
    if (!range) return pickRange(res);
    try {
        const data = await overview({ range });
        const day = data.generatedAt.slice(0, 10);
        res.attachment(`stresscare-weekly-${range}-${day}.csv`);
        res.type('text/csv; charset=utf-8').send(overviewCsv(data));
    } catch (error) {
        serverError(res, 'Making the admin CSV failed', error);
    }
};

// GET /api/admin/admins
export const getAdmins = async (req, res) => {
    try {
        res.json({ success: true, admins: await listAdmins() });
    } catch (error) {
        serverError(res, 'Loading the admin list failed', error);
    }
};

const MAX_EMAIL_LENGTH = 254;
const ADMIN_CHANGE_RATE = { limit: 10, windowMs: 60 * 1000 };

const emailFrom = (body) => {
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    return email.length <= MAX_EMAIL_LENGTH && validateEmail(email) ? email : null;
};

// One role change, body { email }: `change` gives or removes the role, `list` is the answer on success
// (under `key`). Admin and faculty changes share one rate limit.
const roleChange = ({ change, list, key, failed }) => async (req, res) => {
    // Counted before checking, so refused tries count too.
    if (!hit(`admin-roles:${req.userId}`, ADMIN_CHANGE_RATE).ok) {
        return res.status(429).json({ success: false, message: 'Too many changes. Wait a minute and try again.' });
    }
    const email = emailFrom(req.body);
    if (!email) return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
    try {
        const refused = await change({ actorId: req.userId, email });
        if (refused) return res.status(refused.status).json({ success: false, message: refused.message });
        res.json({ success: true, [key]: await list() });
    } catch (error) {
        serverError(res, failed, error);
    }
};

// POST /api/admin/admins and DELETE /api/admin/admins, body { email }. Answers with the new admin list.
export const addAdmin = roleChange({
    change: (input) => setAdmin({ ...input, admin: true }),
    list: listAdmins,
    key: 'admins',
    failed: 'Giving admin access failed',
});
export const removeAdmin = roleChange({
    change: (input) => setAdmin({ ...input, admin: false }),
    list: listAdmins,
    key: 'admins',
    failed: 'Removing admin access failed',
});

// GET /api/admin/faculty
export const getFaculty = async (req, res) => {
    try {
        res.json({ success: true, faculty: await listFaculty() });
    } catch (error) {
        serverError(res, 'Loading the faculty list failed', error);
    }
};

// POST /api/admin/faculty and DELETE /api/admin/faculty, body { email }. Answers with the new faculty list.
export const addFaculty = roleChange({
    change: (input) => setFaculty({ ...input, faculty: true }),
    list: listFaculty,
    key: 'faculty',
    failed: 'Giving faculty access failed',
});
export const removeFaculty = roleChange({
    change: (input) => setFaculty({ ...input, faculty: false }),
    list: listFaculty,
    key: 'faculty',
    failed: 'Removing faculty access failed',
});

// How many rows a list answers: ?limit= from 1 to MAX_LIST, else DEFAULT_LIST.
const DEFAULT_LIST = 50;
const MAX_LIST = 200;
const limitOf = ({ limit }) => {
    const value = Number(limit);
    return Number.isInteger(value) && value >= 1 ? Math.min(value, MAX_LIST) : DEFAULT_LIST;
};

// GET /api/admin/class-scans?limit=: every teacher's scans, newest first, with the class and teacher.
export const getClassScans = async (req, res) => {
    try {
        const scans = await classScanModel.find()
            .sort({ createdAt: -1 })
            .limit(limitOf(req.query))
            .populate('class', 'name section')
            .populate('faculty', 'name')
            .lean();
        const summaries = await scanSummaries(scans);
        res.json({
            success: true,
            scans: summaries.map((summary, index) => ({
                ...summary,
                className: scans[index].class?.name ?? '',
                classSection: scans[index].class?.section ?? '',
                teacherName: scans[index].faculty?.name ?? '',
            })),
        });
    } catch (error) {
        serverError(res, 'Loading class scans failed', error);
    }
};

// A route on one scan by id: `handler(req, res, scan)`, or 404.
const onScan = (handler) => async (req, res) => {
    try {
        const scan = isId(req.params.scanId) ? await classScanModel.findById(req.params.scanId).lean() : null;
        if (!scan) return res.status(404).json({ success: false, message: 'Scan not found.' });
        await handler(req, res, scan);
    } catch (error) {
        serverError(res, 'Loading a class scan failed', error);
    }
};

const asAdmin = (req) => ({ actor: req.userId, actorRole: 'admin' });

// GET /api/admin/class-scans/:scanId and POST /api/admin/class-scans/:scanId/photo-link: as the teacher
// sees them, logged as an admin read.
export const getClassScan = onScan((req, res, scan) => sendScanReport(res, scan, asAdmin(req)));
export const getClassScanPhotoLink = onScan((req, res, scan) => sendScanPhotoLink(res, scan, asAdmin(req)));

const personOf = (user) => (user ? { id: String(user._id), name: user.name } : null);

const idOf = (value) => (value ? String(value) : null);

// GET /api/admin/access-log?limit=: who opened which class scan, photo or sent face check report, newest
// first. A scan read has classId and scanId, a class mood photo read classId and moodId, a class session
// photo read classId and sessionId, a sent report read has reportId; the others are null.
export const getAccessLog = async (req, res) => {
    try {
        const rows = await accessLogModel.find()
            .sort({ at: -1 })
            .limit(limitOf(req.query))
            .populate('actor', 'name')
            .populate('subjects', 'name')
            .lean();
        res.json({
            success: true,
            entries: rows.map((row) => ({
                id: String(row._id),
                at: row.at,
                actor: personOf(row.actor),
                actorRole: row.actorRole,
                action: row.action,
                classId: idOf(row.class),
                scanId: idOf(row.scan),
                moodId: idOf(row.mood),
                sessionId: idOf(row.session),
                reportId: idOf(row.report),
                subjects: row.subjects.filter(Boolean).map(personOf),
            })),
        });
    } catch (error) {
        serverError(res, 'Loading the access log failed', error);
    }
};
