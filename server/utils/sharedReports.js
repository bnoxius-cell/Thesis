import facultyClassModel from '../models/facultyClassModel.js';
import classMemberModel from '../models/classMemberModel.js';
import sharedReportModel from '../models/sharedReportModel.js';
import { sameId } from './groupRoles.js';

// Face check reports a student sent to a teacher (plan 44, section 2.4). A student may only send to a
// teacher of a class they're in, and a report only stays while that's still true: leaving the class, being
// removed from it or the class being deleted takes back every report to that teacher, unless the student
// is still in another of their classes.

// How long the teacher can see a report, unless the student takes it back first (owner, Q5).
export const REPORT_VISIBLE_DAYS = 30;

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
        if (!(await sharesClass(student, faculty))) await sharedReportModel.deleteMany({ student, faculty });
    }
};
