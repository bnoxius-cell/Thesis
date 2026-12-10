// Reading class scans back (plan 44, section 2.4), for the teacher's routes and the admin's alike. A report
// names only the students who were matched, and every report open or photo link writes an access log row
// (section 2.5) before anything is answered.
import fileModel from '../models/fileModel.js';
import classScanResultModel from '../models/classScanResultModel.js';
import accessLogModel from '../models/accessLogModel.js';
import { PHOTO_DAYS, SCAN_BANDS, compareToUsualInClass } from './classScan.js';
import { canRead } from './fileAccess.js';
import { fileError } from './fileBudget.js';
import { getFileLimits } from './fileLimits.js';
import { sendFileError, takeBurst } from './fileResponse.js';
import { issueFileLinks } from './storedFiles.js';
import { serverError } from './httpErrors.js';

const emptyCounts = () => Object.fromEntries(SCAN_BANDS.map((band) => [band, 0]));

// Until when the photo is kept, or null once it's gone (or was never stored).
export const photoKeptUntil = (scan) => (scan.photo ? scan.photoExpiresAt : null);

const scanSummary = (scan, counts) => ({
    id: String(scan._id),
    createdAt: scan.createdAt,
    moment: scan.moment,
    note: scan.note,
    facesMatched: scan.facesMatched,
    counts,
    photoKeptUntil: photoKeptUntil(scan),
});

// The list view of `scans`: each with how many of its students fell in each band.
export const scanSummaries = async (scans) => {
    const grouped = await classScanResultModel.aggregate([
        { $match: { scan: { $in: scans.map(({ _id }) => _id) } } },
        { $group: { _id: { scan: '$scan', band: '$band' }, count: { $sum: 1 } } },
    ]);
    const countsOf = new Map(scans.map(({ _id }) => [String(_id), emptyCounts()]));
    grouped.forEach(({ _id, count }) => { countsOf.get(String(_id.scan))[_id.band] = count; });
    return scans.map((scan) => scanSummary(scan, countsOf.get(String(scan._id))));
};

// Each student's readable tensions in the class from before `before`, newest first.
const earlierTensions = async (classId, studentIds, before) => {
    const rows = await classScanResultModel
        .find({ class: classId, student: { $in: studentIds }, tension: { $ne: null }, createdAt: { $lt: before } })
        .sort({ createdAt: -1 })
        .select('student tension')
        .lean();
    const byStudent = new Map();
    rows.forEach(({ student, tension }) => {
        const key = String(student);
        byStudent.set(key, [...(byStudent.get(key) ?? []), tension]);
    });
    return byStudent;
};

// The full report of one scan: the summary plus a row per matched student (name, band, tension, how it
// compares with their own earlier scans in this class). Also answers the students it names. Not logged:
// sendScanReport logs every open.
export const scanReport = async (scan) => {
    const results = await classScanResultModel.find({ scan: scan._id }).populate('student', 'name').lean();
    const rows = results.filter(({ student }) => student);
    const studentIds = rows.map(({ student }) => student._id);
    const earlier = await earlierTensions(scan.class, studentIds, scan.createdAt);
    const counts = emptyCounts();
    rows.forEach(({ band }) => { counts[band] += 1; });
    const report = {
        ...scanSummary(scan, counts),
        rows: rows
            .map(({ student, band, unsureReason, tension }) => ({
                studentId: String(student._id),
                name: student.name,
                band,
                unsureReason,
                tension,
                usual: compareToUsualInClass(tension, earlier.get(String(student._id)) ?? []),
            }))
            .sort((a, b) => a.name.localeCompare(b.name)),
    };
    return { report, studentIds };
};

const logAccess = ({ scan, actor, actorRole, action, subjects }) => accessLogModel.create({
    actor, actorRole, action, class: scan.class, scan: scan._id, subjects,
});

// Answers one scan's report to a teacher ('faculty') or an admin, logged first.
export const sendScanReport = async (res, scan, { actor, actorRole }) => {
    try {
        const { report, studentIds } = await scanReport(scan);
        await logAccess({ scan, actor, actorRole, action: 'scan', subjects: studentIds });
        res.json({ success: true, report });
    } catch (error) {
        serverError(res, 'Loading a class scan report failed', error);
    }
};

// Answers one short-lived link to the scan's photo, logged before it's sent. 410 once the photo is gone.
export const sendScanPhotoLink = async (res, scan, { actor, actorRole }) => {
    res.set('Cache-Control', 'no-store');
    if (!scan.photo) {
        if (!scan.photoDeletedAt) return res.status(404).json({ success: false, message: 'This scan has no photo.' });
        const expired = scan.photoExpiresAt && scan.photoExpiresAt <= scan.photoDeletedAt;
        return res.status(410).json({
            success: false,
            message: expired ? `This photo was deleted after ${PHOTO_DAYS} days.` : 'This photo was deleted.',
        });
    }
    try {
        takeBurst(res, `links:${actor}`, getFileLimits().linkBurst);
        const row = await fileModel.findOne({ _id: scan.photo, scan: scan._id, scope: 'classScan' });
        if (!row || !(await canRead(actor, row))) throw fileError('not_found');
        const [link] = await issueFileLinks([row], { userId: actor });
        const subjects = await classScanResultModel.distinct('student', { scan: scan._id });
        await logAccess({ scan, actor, actorRole, action: 'photo', subjects });
        res.json({ success: true, link: { url: link.url, expiresAt: link.expiresAt } });
    } catch (error) {
        sendFileError(res, error, 'Making a class scan photo link failed');
    }
};
