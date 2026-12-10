import facultyClassModel from '../models/facultyClassModel.js';
import classMemberModel from '../models/classMemberModel.js';
import faceTemplateModel from '../models/faceTemplateModel.js';
import scanMatchModel from '../models/scanMatchModel.js';

// Everything that goes with a class membership, a class or a face enrolment (plan 44, section 4). One
// place, so the class scan batches add their data here and every way out (opting out, un-enrolling,
// leaving, being removed, deleting a class or an account) deletes it.

// What the class scans hold about a student, in one class or (without classId) in all of them: match
// tokens naming them, so a photo with them clear can't be saved from one.
export const forgetStudentInScans = async (studentId, { classId } = {}) => {
    await scanMatchModel.deleteMany({ 'matches.student': studentId, ...(classId && { class: classId }) });
};

const forgetClassScans = async (classIds) => {
    await scanMatchModel.deleteMany({ class: { $in: classIds } });
};

// The student stops taking part in one class's scans. The choice goes first, so matching stops at once.
export const optOutOfClassScans = async (studentId, classId) => {
    await classMemberModel.updateOne(
        { class: classId, student: studentId },
        { $set: { scanOptInAt: null, scanOptInVersion: null } },
    );
    await forgetStudentInScans(studentId, { classId });
};

// Un-enrolment: the face template, every class opt-in and everything the scans hold about them.
export const unenrolStudent = async (studentId) => {
    await faceTemplateModel.deleteOne({ user: studentId });
    await classMemberModel.updateMany({ student: studentId }, { $set: { scanOptInAt: null, scanOptInVersion: null } });
    await forgetStudentInScans(studentId);
};

// Memberships matching `filter` (a student leaving, a teacher removing them, a deleted account), with
// what the scans hold about each of them in that class. Answers how many went.
export const removeMemberships = async (filter) => {
    const rows = await classMemberModel.find(filter).select('class student').lean();
    if (!rows.length) return 0;
    const { deletedCount } = await classMemberModel.deleteMany({ _id: { $in: rows.map(({ _id }) => _id) } });
    await Promise.all(rows.map(({ class: classId, student }) => forgetStudentInScans(student, { classId })));
    return deletedCount;
};

// Classes matching `filter` with everything in them. The class goes first, so nobody can join it while
// its memberships are being deleted.
export const deleteClasses = async (filter) => {
    const classes = await facultyClassModel.find(filter).select('_id').lean();
    if (!classes.length) return 0;
    const ids = classes.map(({ _id }) => _id);
    const { deletedCount } = await facultyClassModel.deleteMany({ _id: { $in: ids } });
    await forgetClassScans(ids);
    await classMemberModel.deleteMany({ class: { $in: ids } });
    return deletedCount;
};

export const deleteClass = (classId) => deleteClasses({ _id: classId });
