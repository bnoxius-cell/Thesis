import facultyClassModel from '../models/facultyClassModel.js';
import classMemberModel from '../models/classMemberModel.js';
import faceTemplateModel from '../models/faceTemplateModel.js';
import scanMatchModel from '../models/scanMatchModel.js';
import classScanModel from '../models/classScanModel.js';
import classScanResultModel from '../models/classScanResultModel.js';
import classMoodModel from '../models/classMoodModel.js';
import classSessionModel from '../models/classSessionModel.js';
import accessLogModel, { SCAN_ACTIONS } from '../models/accessLogModel.js';
import { removeFiles } from './storedFiles.js';
import { forgetReportsOutsideClasses } from './sharedReports.js';

// Everything that goes with a class membership, a class or a face enrolment (plan 44, section 4). One
// place, so the class scan batches add their data here and every way out (opting out, un-enrolling,
// leaving, being removed, deleting a class or an account) deletes it.

// The photos of the `model` rows matching `filter`. The file goes first, so it stops handing out links
// at once (removeFiles leaves any object it can't delete yet to the sweeper); then the row forgets it.
// Answers how many photos went.
const deletePhotos = async (model, filter, now = new Date()) => {
    const rows = await model.find({ ...filter, photo: { $ne: null } }).select('photo').lean();
    for (const { _id, photo } of rows) {
        await removeFiles({ _id: photo });
        await model.updateOne({ _id, photo }, { $set: { photo: null, photoDeletedAt: now } });
    }
    return rows.length;
};

// The review photos of the scans matching `filter`.
export const deleteScanPhotos = (filter, now) => deletePhotos(classScanModel, filter, now);

// The photos of the class moods matching `filter`; the totals stay.
export const deleteMoodPhotos = (filter, now) => deletePhotos(classMoodModel, filter, now);

// Class moods matching `filter` with their photos. Answers how many went.
export const deleteMoods = async (filter) => {
    await deleteMoodPhotos(filter);
    const { deletedCount } = await classMoodModel.deleteMany(filter);
    return deletedCount;
};

// A class session holds a photo per sample, so these two can't go through deletePhotos.

// One of a session's photos; its counts stay. The caller has checked that the photo is this session's.
export const deleteSessionPhoto = async (sessionId, photoId, now = new Date()) => {
    await removeFiles({ _id: photoId });
    await classSessionModel.updateOne(
        { _id: sessionId, 'samples.photo': photoId },
        { $set: { 'samples.$.photo': null, 'samples.$.photoDeletedAt': now } },
    );
};

// Every photo of the sessions matching `filter`; the counts stay. Only the photos whose files were removed
// are forgotten, so one saved meanwhile isn't left without its row. Answers how many photos went.
export const deleteSessionPhotos = async (filter, now = new Date()) => {
    const sessions = await classSessionModel.find({ ...filter, samples: { $elemMatch: { photo: { $ne: null } } } })
        .select('samples.photo').lean();
    let count = 0;
    for (const { _id, samples } of sessions) {
        const photos = samples.map(({ photo }) => photo).filter(Boolean);
        for (const photo of photos) await removeFiles({ _id: photo });
        await classSessionModel.updateOne(
            { _id },
            { $set: { 'samples.$[kept].photo': null, 'samples.$[kept].photoDeletedAt': now } },
            { arrayFilters: [{ 'kept.photo': { $in: photos } }] },
        );
        count += photos.length;
    }
    return count;
};

// Class sessions matching `filter` with their photos. Answers how many went.
export const deleteSessions = async (filter) => {
    const ids = (await classSessionModel.find(filter).select('_id').lean()).map(({ _id }) => _id);
    await deleteSessionPhotos({ _id: { $in: ids } });
    const { deletedCount } = await classSessionModel.deleteMany({ _id: { $in: ids } });
    // A photo saved while this ran. With the rows gone no more can be, so this takes the last of them.
    for (const id of ids) await removeFiles({ session: id });
    return deletedCount;
};

// Scans matching `filter` with their photos and results. Access log rows stay.
export const deleteScans = async (filter) => {
    const ids = (await classScanModel.find(filter).select('_id').lean()).map(({ _id }) => _id);
    if (!ids.length) return 0;
    await deleteScanPhotos({ _id: { $in: ids } });
    await classScanResultModel.deleteMany({ scan: { $in: ids } });
    const { deletedCount } = await classScanModel.deleteMany({ _id: { $in: ids } });
    return deletedCount;
};

// What the class scans hold about a student, in one class or (without classId) in all of them: their
// place in match tokens (each such token is marked, so a photo with them clear can't be saved from it and
// the teacher hears that someone's choice changed), every photo they're clear in
// (the whole photo), their result rows, and their id in the scans' access log rows. Other students' rows
// stay, and so do face check reports they sent (those follow the class memberships, not the scans).
export const forgetStudentInScans = async (studentId, { classId } = {}) => {
    const inClass = classId ? { class: classId } : {};
    await scanMatchModel.updateMany(
        { 'matches.student': studentId, ...inClass },
        { $pull: { matches: { student: studentId } }, $set: { choiceChanged: true } },
    );
    const scanIds = await classScanResultModel.distinct('scan', { student: studentId, ...inClass });
    await deleteScanPhotos({ _id: { $in: scanIds } });
    await classScanResultModel.deleteMany({ student: studentId, ...inClass });
    await accessLogModel.updateMany(
        { subjects: studentId, action: { $in: SCAN_ACTIONS }, ...inClass },
        { $pull: { subjects: studentId } },
    );
};

const forgetClassScans = async (classIds) => {
    await scanMatchModel.deleteMany({ class: { $in: classIds } });
    await deleteScans({ class: { $in: classIds } });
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

// The { student, faculty } of each membership row ({ class, student }), for forgetReportsOutsideClasses.
// `classes` are the rows' classes with their `faculty`.
const teacherPairs = (rows, classes) => {
    const teacherOf = new Map(classes.map(({ _id, faculty }) => [String(_id), faculty]));
    return rows
        .filter(({ class: classId }) => teacherOf.has(String(classId)))
        .map(({ class: classId, student }) => ({ student, faculty: teacherOf.get(String(classId)) }));
};

// Memberships matching `filter` (a student leaving, a teacher removing them, a deleted account), with
// what the scans hold about each of them in that class and the reports they sent its teacher (unless they
// still share another class). Answers how many went.
export const removeMemberships = async (filter) => {
    const rows = await classMemberModel.find(filter).select('class student').lean();
    if (!rows.length) return 0;
    const classes = await facultyClassModel.find({ _id: { $in: rows.map((row) => row.class) } }).select('faculty').lean();
    const { deletedCount } = await classMemberModel.deleteMany({ _id: { $in: rows.map(({ _id }) => _id) } });
    await Promise.all(rows.map(({ class: classId, student }) => forgetStudentInScans(student, { classId })));
    await forgetReportsOutsideClasses(teacherPairs(rows, classes));
    return deletedCount;
};

// Classes matching `filter` with everything in them, and the reports their students sent the teacher
// (unless they share another class). The class goes first, so nobody can join it while its memberships
// are being deleted.
export const deleteClasses = async (filter) => {
    const classes = await facultyClassModel.find(filter).select('faculty').lean();
    if (!classes.length) return 0;
    const ids = classes.map(({ _id }) => _id);
    const { deletedCount } = await facultyClassModel.deleteMany({ _id: { $in: ids } });
    await forgetClassScans(ids);
    await deleteMoods({ class: { $in: ids } });
    await deleteSessions({ class: { $in: ids } });
    const members = await classMemberModel.find({ class: { $in: ids } }).select('class student').lean();
    await classMemberModel.deleteMany({ class: { $in: ids } });
    await forgetReportsOutsideClasses(teacherPairs(members, classes));
    return deletedCount;
};

export const deleteClass = (classId) => deleteClasses({ _id: classId });
