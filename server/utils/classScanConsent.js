import classMemberModel from '../models/classMemberModel.js';
import faceTemplateModel from '../models/faceTemplateModel.js';
import { CLASS_SCAN_CONSENT_VERSION } from './classScan.js';

// Who may be in a class's scans (plan 44, section 2.2): a member who opted in to that class and enrolled
// their face, both under the current consent text. Matching asks before comparing faces; saving a scan
// asks again, so a photo with someone clear is never kept after they withdrew.

export const OPTED_IN = Object.freeze({ scanOptInAt: { $ne: null }, scanOptInVersion: CLASS_SCAN_CONSENT_VERSION });

// `user` is an id or a query on ids.
export const enrolmentFilter = (user) => ({ user, consentVersion: CLASS_SCAN_CONSENT_VERSION });

// Which of `studentIds` are in the class's scans right now, as a Set of id strings.
export const consentingStudents = async (classId, studentIds) => {
    const members = await classMemberModel.find({ class: classId, student: { $in: studentIds }, ...OPTED_IN })
        .select('student')
        .lean();
    if (!members.length) return new Set();
    const enrolled = await faceTemplateModel.find(enrolmentFilter({ $in: members.map(({ student }) => student) }))
        .select('user')
        .lean();
    return new Set(enrolled.map(({ user }) => String(user)));
};
