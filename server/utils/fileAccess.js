// Who may get a link to a stored file (plan 18, 3.6). Checked again on every request, so a member
// who leaves a group loses access at once. Routes answer 404 whenever this says no.
import groupModel from '../models/groupMode.js';
import groupMessageModel from '../models/groupMessageModel.js';
import userModel from '../models/userModel.js';
import classScanModel from '../models/classScanModel.js';
import classMoodModel from '../models/classMoodModel.js';
import classSessionModel from '../models/classSessionModel.js';
import facultyClassModel from '../models/facultyClassModel.js';
import { isAdminUser } from './adminAccess.js';
import { isFacultyUser } from './facultyAccess.js';
import { sameId } from './groupRoles.js';

// chat: a member of the file's group right now, and the message is still there (not a tombstone)
// in that same group.
const canReadChat = async (userId, file) => {
    if (!file.group || !file.message) return false;
    const [member, message] = await Promise.all([
        groupModel.exists({ _id: file.group, members: userId }),
        groupMessageModel.exists({ _id: file.message, group: file.group, deletedAt: null }),
    ]);
    return Boolean(member && message);
};

// classScan: an admin, or the class's teacher while they are still faculty. The scan must still hold
// this photo, so a photo deleted from its scan can't be opened.
const canReadClassScan = async (userId, file) => {
    if (!file.scan) return false;
    const [user, scan] = await Promise.all([
        userModel.findById(userId).select('email isAccountVerified isAdmin isFaculty').lean(),
        classScanModel.findOne({ _id: file.scan, photo: file._id }).select('class').lean(),
    ]);
    if (!user || !scan) return false;
    if (isAdminUser(user)) return true;
    return isFacultyUser(user) && Boolean(await facultyClassModel.exists({ _id: scan.class, faculty: userId }));
};

// A photo only the class's teacher can open, while they are still faculty; admins can't (owner, plan 46
// Q1). `holder` queries for the row that must still hold the photo.
const canReadTeacherPhoto = async (userId, holder) => {
    const [user, row] = await Promise.all([
        userModel.findById(userId).select('isAccountVerified isFaculty').lean(),
        holder.select('class').lean(),
    ]);
    if (!user || !row || !isFacultyUser(user)) return false;
    return Boolean(await facultyClassModel.exists({ _id: row.class, faculty: userId }));
};

const canReadClassMood = async (userId, file) => Boolean(file.mood)
    && canReadTeacherPhoto(userId, classMoodModel.findOne({ _id: file.mood, photo: file._id }));

// Not past `photoExpiresAt`, even before the hourly job has deleted the photo.
const canReadClassSession = async (userId, file) => Boolean(file.session)
    && canReadTeacherPhoto(userId, classSessionModel.findOne({
        _id: file.session, 'samples.photo': file._id, photoExpiresAt: { $gt: new Date() },
    }));

const READERS = {
    library: async (userId, file) => sameId(file.owner, userId),
    chat: canReadChat,
    classScan: canReadClassScan,
    classMood: canReadClassMood,
    classSession: canReadClassSession,
};

// Anything without a reader: no.
export const canRead = async (userId, file) => {
    if (!userId || !file || !Object.hasOwn(READERS, file.scope)) return false;
    return READERS[file.scope](userId, file);
};
