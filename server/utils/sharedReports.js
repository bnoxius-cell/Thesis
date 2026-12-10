import facultyClassModel from '../models/facultyClassModel.js';
import classMemberModel from '../models/classMemberModel.js';
import sharedReportModel from '../models/sharedReportModel.js';
import notificationModel from '../models/notificationModel.js';
import { sameId } from './groupRoles.js';
import { isId } from './httpErrors.js';

// Face check reports a student sent to a teacher (plan 44, section 2.4). A student may only send to a
// teacher of a class they're in, and a report only stays while that's still true: leaving the class, being
// removed from it or the class being deleted takes back every report to that teacher, unless the student
// is still in another of their classes.

// How long the teacher can see a report, unless the student takes it back first (owner, Q5).
export const REPORT_VISIBLE_DAYS = 30;

const REPORT_LINK_PREFIX = '/teaching/reports/';

// Where the teacher's "new report" notification opens the report.
export const reportLink = (reportId) => `${REPORT_LINK_PREFIX}${reportId}`;

// The teacher's notifications for these reports, so a report that's gone leaves nothing naming the student.
export const deleteReportNotices = (facultyId, reportIds) => notificationModel.deleteMany({
    recipient: facultyId, type: 'face_report', link: { $in: reportIds.map(reportLink) },
});

// Every report the student sent the teacher, with the teacher's notifications for them.
const deleteReports = async (student, faculty) => {
    const ids = await sharedReportModel.distinct('_id', { student, faculty });
    if (!ids.length) return;
    await sharedReportModel.deleteMany({ _id: { $in: ids } });
    await deleteReportNotices(faculty, ids);
};

// Whether the student is in any class the teacher owns.
export const sharesClass = async (studentId, facultyId) => {
    const classIds = await facultyClassModel.distinct('_id', { faculty: facultyId });
    return Boolean(await classMemberModel.exists({ student: studentId, class: { $in: classIds } }));
};

// After memberships went: `pairs` are [{ student, faculty }] that just lost one. Run it after the
// memberships are deleted, so a remaining class still counts and a removed one doesn't.
export const forgetReportsOutsideClasses = async (pairs) => {
    const unique = pairs.filter((pair, index) => pairs.findIndex((other) => (
        sameId(other.student, pair.student) && sameId(other.faculty, pair.faculty)
    )) === index);
    for (const { student, faculty } of unique) {
        if (!(await sharesClass(student, faculty))) await deleteReports(student, faculty);
    }
};

// Report notifications whose report is gone without anyone deleting it here: past `expiresAt` (the TTL
// index) or an account deleted. Hourly, from utils/classScanJob.js. Answers how many went.
export const forgetOrphanReportNotices = async () => {
    const notices = await notificationModel.find({ type: 'face_report' }).select('link').lean();
    const reportIdOf = ({ link }) => (link.startsWith(REPORT_LINK_PREFIX) ? link.slice(REPORT_LINK_PREFIX.length) : '');
    const ids = notices.map(reportIdOf).filter(isId);
    const kept = new Set((await sharedReportModel.distinct('_id', { _id: { $in: ids } })).map(String));
    const orphans = notices.filter((notice) => !kept.has(reportIdOf(notice)));
    if (!orphans.length) return 0;
    const { deletedCount } = await notificationModel.deleteMany({ _id: { $in: orphans.map(({ _id }) => _id) } });
    return deletedCount;
};
