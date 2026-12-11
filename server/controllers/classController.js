import userModel from '../models/userModel.js';
import facultyClassModel, { CLASS_NAME_MAX, CLASS_SECTION_MAX } from '../models/facultyClassModel.js';
import classMemberModel from '../models/classMemberModel.js';
import classSessionModel from '../models/classSessionModel.js';
import { FACULTY_AGREEMENT_VERSION, isFacultyUser } from '../utils/facultyAccess.js';
import { CLASS_SCAN_CONSENT_VERSION } from '../utils/classScan.js';
import { MODE_GAP_HOURS } from '../utils/classMood.js';
import { deleteClass, removeMemberships } from '../utils/classCascade.js';
import { uniqueJoinCode, joinCodeFrom } from '../utils/joinCodes.js';
import { sameId } from '../utils/groupRoles.js';
import { hit } from '../utils/rateLimit.js';
import { isId, serverError } from '../utils/httpErrors.js';

// Faculty classes (plan 44). Teacher routes run behind requireFaculty (see classRoutes.js) and only ever
// find classes by the teacher's own id, so someone else's class answers 404 like a missing one. Student
// routes only touch the signed-in student's own memberships. A roster shows names and pictures only.
export const NO_CLASS = 'Class not found.';
const NO_CODE = 'No class uses that code.';
const NOT_MEMBER = "That student isn't in this class.";
// Codes can't be guessed quickly: each try counts, found or not.
const JOIN_RATE = { limit: 10, windowMs: 60 * 1000 };
const DUPLICATE_KEY = 11000;

export const fail = (res, status, message) => res.status(status).json({ success: false, message });

// A trimmed string field from the body: { value } when it fits, { error } when it doesn't, {} when it was
// left out and isn't required.
export const textFrom = (value, { label, max, required, allowEmpty = false }) => {
    if (value === undefined && !required) return {};
    if (typeof value !== 'string') return { error: `Enter a ${label}.` };
    const text = value.trim();
    if (!text && !allowEmpty) return { error: `Enter a ${label}.` };
    if (text.length > max) return { error: `Keep the ${label} to ${max} characters.` };
    return { value: text };
};

// The class fields a teacher sent. `creating` needs a name; an edit changes only what it sends.
const classFieldsFrom = (body, { creating }) => {
    const name = textFrom(body?.name, { label: 'class name', max: CLASS_NAME_MAX, required: creating });
    if (name.error) return { error: name.error };
    const section = textFrom(body?.section, { label: 'section', max: CLASS_SECTION_MAX, required: false, allowEmpty: true });
    if (section.error) return { error: section.error };
    const fields = {};
    if (name.value !== undefined) fields.name = name.value;
    if (section.value !== undefined) fields.section = section.value;
    return { fields };
};

const teacherClass = (row, memberCount) => ({
    id: String(row._id),
    name: row.name,
    section: row.section,
    joinCode: row.joinCode,
    memberCount,
    archivedAt: row.archivedAt,
    lastScanAt: row.lastScanAt ?? null,
    lastMoodAt: row.lastMoodAt ?? null,
    lastSessionAt: row.lastSessionAt ?? null,
    createdAt: row.createdAt,
});

// Whether a membership is in the class's scans under the current consent text.
const inClassScans = (membership) => Boolean(
    membership?.scanOptInAt && membership.scanOptInVersion === CLASS_SCAN_CONSENT_VERSION,
);

// `row` is the class with its teacher populated (TEACHER_FIELDS). `sessions` is how many class sessions
// were recorded and when the last ended (null for none), so recording is never hidden from the class.
const studentClass = (row, membership, sessions) => ({
    id: String(row._id),
    name: row.name,
    section: row.section,
    teacherName: row.faculty?.name ?? '',
    scanOptIn: inClassScans(membership),
    sessions,
});

// Answers a lookup from a class id to { count, lastAt } of its ended sessions, or null when it has none.
// Nothing else about a session reaches a student.
const sessionsByClass = async (classIds) => {
    const rows = await classSessionModel.aggregate([
        { $match: { class: { $in: classIds }, state: 'ended' } },
        { $group: { _id: '$class', count: { $sum: 1 }, lastAt: { $max: '$endedAt' } } },
    ]);
    const byClass = new Map(rows.map(({ _id, count, lastAt }) => [String(_id), { count, lastAt }]));
    return (classId) => byClass.get(String(classId)) ?? null;
};

// Enough of the teacher to name them and to hide the class from students once they aren't faculty.
export const TEACHER_FIELDS = 'name isAccountVerified isFaculty';
export const visibleToStudents = (row) => isFacultyUser(row?.faculty);

// The student's own membership of a class, with the class's teacher (TEACHER_FIELDS) populated, or null.
// `classId` must be a valid id.
export const ownMembership = (studentId, classId) => classMemberModel.findOne({ class: classId, student: studentId })
    .populate({ path: 'class', select: 'faculty', populate: { path: 'faculty', select: TEACHER_FIELDS } })
    .lean();

// Joining a class and enrolling a face need a verified account. Answers the refusal, or null.
export const studentRefusal = async (userId) => {
    const user = await userModel.findById(userId).select('isAccountVerified').lean();
    // A session cookie can outlive its account.
    if (!user) return { status: 404, message: 'User not found.' };
    if (!user.isAccountVerified) return { status: 403, message: 'Verify your email first.' };
    return null;
};

// The teacher's own class with this id, or null (also for a malformed id).
export const ownClass = (req, id) => (isId(id)
    ? facultyClassModel.findOne({ _id: id, faculty: req.faculty._id }).lean()
    : null);

// Stamps one mode's last save (`field`) on the teacher's class, only while the other mode's (`other`) gap
// is over. One write, so a class scan and a class mood saved at the same moment can't both pass. Answers
// the class, or null when it's gone or the gap still holds.
export const claimMode = (classId, facultyId, { field, other }, now = new Date()) => {
    const gapStart = new Date(now.getTime() - MODE_GAP_HOURS * 60 * 60 * 1000);
    return facultyClassModel.findOneAndUpdate(
        { _id: classId, faculty: facultyId, $or: [{ [other]: null }, { [other]: { $lte: gapStart } }] },
        { $max: { [field]: now } },
        { returnDocument: 'after' },
    ).lean();
};

const memberCount = (classId) => classMemberModel.countDocuments({ class: classId });

// POST /api/classes/faculty/agreement { version }: accepts the Faculty agreement. The version must be the
// text the server knows, so the record says exactly what the teacher accepted.
export const acceptFacultyAgreement = async (req, res) => {
    if (req.body?.version !== FACULTY_AGREEMENT_VERSION) {
        return fail(res, 400, 'Reload the page to see the latest Faculty agreement, then accept it again.');
    }
    try {
        const facultyAgreementAt = new Date();
        const { matchedCount } = await userModel.updateOne(
            { _id: req.faculty._id, isFaculty: true },
            { $set: { facultyAgreementAt, facultyAgreementVersion: FACULTY_AGREEMENT_VERSION } },
        );
        if (!matchedCount) return fail(res, 404, 'Not found.');
        res.json({ success: true, facultyAgreementAt });
    } catch (error) {
        serverError(res, 'Accepting the Faculty agreement failed', error);
    }
};

// GET /api/classes/teaching: the teacher's classes, oldest first, with how many students are in each.
export const listTeaching = async (req, res) => {
    try {
        const classes = await facultyClassModel.find({ faculty: req.faculty._id }).sort({ createdAt: 1 }).lean();
        const counts = await classMemberModel.aggregate([
            { $match: { class: { $in: classes.map(({ _id }) => _id) } } },
            { $group: { _id: '$class', count: { $sum: 1 } } },
        ]);
        const countOf = new Map(counts.map(({ _id, count }) => [String(_id), count]));
        res.json({ success: true, classes: classes.map((row) => teacherClass(row, countOf.get(String(row._id)) ?? 0)) });
    } catch (error) {
        serverError(res, 'Loading classes failed', error);
    }
};

// POST /api/classes/teaching { name, section? }
export const createClass = async (req, res) => {
    const { fields, error } = classFieldsFrom(req.body, { creating: true });
    if (error) return fail(res, 400, error);
    try {
        const joinCode = await uniqueJoinCode(facultyClassModel);
        const created = await facultyClassModel.create({ faculty: req.faculty._id, ...fields, joinCode });
        res.status(201).json({ success: true, class: teacherClass(created.toObject(), 0) });
    } catch (err) {
        serverError(res, 'Creating a class failed', err);
    }
};

// PATCH /api/classes/teaching/:id { name?, section?, newCode?: true }: newCode gives the class a fresh
// join code, so the old one stops working.
export const updateClass = async (req, res) => {
    const { fields, error } = classFieldsFrom(req.body, { creating: false });
    if (error) return fail(res, 400, error);
    const newCode = req.body?.newCode === true;
    if (!Object.keys(fields).length && !newCode) return fail(res, 400, 'Nothing to change.');
    if (!isId(req.params.id)) return fail(res, 404, NO_CLASS);
    try {
        if (newCode) fields.joinCode = await uniqueJoinCode(facultyClassModel);
        const updated = await facultyClassModel.findOneAndUpdate(
            { _id: req.params.id, faculty: req.faculty._id },
            { $set: fields },
            { returnDocument: 'after', runValidators: true },
        ).lean();
        if (!updated) return fail(res, 404, NO_CLASS);
        res.json({ success: true, class: teacherClass(updated, await memberCount(updated._id)) });
    } catch (err) {
        serverError(res, 'Changing a class failed', err);
    }
};

// DELETE /api/classes/teaching/:id: the class and everything in it (utils/classCascade.js).
export const removeClass = async (req, res) => {
    try {
        const found = await ownClass(req, req.params.id);
        if (!found) return fail(res, 404, NO_CLASS);
        await deleteClass(found._id);
        res.json({ success: true });
    } catch (error) {
        serverError(res, 'Deleting a class failed', error);
    }
};

// GET /api/classes/teaching/:id/members: names and pictures only, never emails or anything a student chose.
export const listMembers = async (req, res) => {
    try {
        const found = await ownClass(req, req.params.id);
        if (!found) return fail(res, 404, NO_CLASS);
        const rows = await classMemberModel.find({ class: found._id })
            .sort({ createdAt: 1 })
            .populate('student', 'name avatar')
            .lean();
        const members = rows
            .filter(({ student }) => student)
            .map(({ student }) => ({ id: String(student._id), name: student.name, avatar: student.avatar }));
        res.json({ success: true, members });
    } catch (error) {
        serverError(res, 'Loading class members failed', error);
    }
};

// DELETE /api/classes/teaching/:id/members/:studentId
export const removeMember = async (req, res) => {
    try {
        const found = await ownClass(req, req.params.id);
        if (!found) return fail(res, 404, NO_CLASS);
        const removed = isId(req.params.studentId)
            ? await removeMemberships({ class: found._id, student: req.params.studentId })
            : 0;
        if (!removed) return fail(res, 404, NOT_MEMBER);
        res.json({ success: true });
    } catch (error) {
        serverError(res, 'Removing a class member failed', error);
    }
};

// POST /api/classes/join { code }: any case, spaces allowed. Joining twice answers like the first time.
export const joinClass = async (req, res) => {
    // Counted before checking, so wrong guesses count too.
    if (!hit(`class-join:${req.userId}`, JOIN_RATE).ok) {
        return fail(res, 429, 'Too many tries. Wait a minute and try again.');
    }
    const code = joinCodeFrom(req.body?.code);
    if (!code) return fail(res, 404, NO_CODE);
    try {
        // A deleted account mustn't end up on a roster.
        const refusal = await studentRefusal(req.userId);
        if (refusal) return fail(res, refusal.status, refusal.message);
        const found = await facultyClassModel.findOne({ joinCode: code, archivedAt: null })
            .populate('faculty', TEACHER_FIELDS)
            .lean();
        // A teacher whose faculty access was removed: their classes are hidden, so the code finds nothing.
        if (!visibleToStudents(found)) return fail(res, 404, NO_CODE);
        if (sameId(found.faculty._id, req.userId)) return fail(res, 400, "You teach this class, so you can't join it.");

        let membership;
        try {
            membership = (await classMemberModel.create({ class: found._id, student: req.userId })).toObject();
        } catch (error) {
            if (error?.code !== DUPLICATE_KEY) throw error;
            membership = await classMemberModel.findOne({ class: found._id, student: req.userId }).lean();
        }
        // Deleted while joining: its memberships may already have been cleared, so this one goes too.
        if (!(await facultyClassModel.exists({ _id: found._id }))) {
            await removeMemberships({ class: found._id, student: req.userId });
            return fail(res, 404, NO_CODE);
        }
        const sessionsOf = await sessionsByClass([found._id]);
        res.json({ success: true, class: studentClass(found, membership, sessionsOf(found._id)) });
    } catch (error) {
        serverError(res, 'Joining a class failed', error);
    }
};

// GET /api/classes/mine: the classes the student is in, in the order they joined. Classes of a teacher
// who is no longer faculty are left out; the memberships stay for when access is given back.
export const listMine = async (req, res) => {
    try {
        const rows = await classMemberModel.find({ student: req.userId })
            .sort({ createdAt: 1 })
            .populate({ path: 'class', select: 'name section faculty', populate: { path: 'faculty', select: TEACHER_FIELDS } })
            .lean();
        const visible = rows.filter((row) => visibleToStudents(row.class));
        const sessionsOf = await sessionsByClass(visible.map((row) => row.class._id));
        const classes = visible.map((row) => studentClass(row.class, row, sessionsOf(row.class._id)));
        res.json({ success: true, classes });
    } catch (error) {
        serverError(res, 'Loading your classes failed', error);
    }
};

// DELETE /api/classes/mine/:id: leaves the class (utils/classCascade.js).
export const leaveClass = async (req, res) => {
    try {
        const removed = isId(req.params.id)
            ? await removeMemberships({ class: req.params.id, student: req.userId })
            : 0;
        if (!removed) return fail(res, 404, NO_CLASS);
        res.json({ success: true });
    } catch (error) {
        serverError(res, 'Leaving a class failed', error);
    }
};
