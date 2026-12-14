import subjectModel from '../models/subjectModel.js';
import taskModel from '../models/taskModel.js';
import taskShareModel from '../models/taskShareModel.js';
import reviewerModel from '../models/reviewerModel.js';
import reviewerAttemptModel from '../models/reviewerAttemptModel.js';
import flashcardDeckModel from '../models/flashcardDeckModel.js';
import flashcardModel from '../models/flashcardModel.js';
import aiRequestModel from '../models/aiRequestModel.js';
import scheduleModel from '../models/scheduleModel.js';
import groupModel from '../models/groupMode.js';
import groupMessageModel from '../models/groupMessageModel.js';
import groupTaskModel from '../models/groupTaskModel.js';
import classChoiceModel from '../models/classChoiceModel.js';
import classProposalModel from '../models/classProposalModel.js';
import notificationModel from '../models/notificationModel.js';
import pushSubscriptionModel from '../models/pushSubscriptionModel.js';
import friendModel from '../models/Friend.js';
import userModel from '../models/userModel.js';
import feedbackModel from '../models/feedbackModel.js';
import fileModel from '../models/fileModel.js';
import fileFolderModel from '../models/fileFolderModel.js';
import fileUserDayModel from '../models/fileUserDayModel.js';
import workloadSnapshotModel from '../models/workloadSnapshotModel.js';
import faceReadingModel from '../models/faceReadingModel.js';
import adminChangeModel from '../models/adminChangeModel.js';
import facultyChangeModel from '../models/facultyChangeModel.js';
import facultyClassModel from '../models/facultyClassModel.js';
import classMemberModel from '../models/classMemberModel.js';
import faceTemplateModel from '../models/faceTemplateModel.js';
import scanMatchModel from '../models/scanMatchModel.js';
import classScanModel from '../models/classScanModel.js';
import classScanResultModel from '../models/classScanResultModel.js';
import classMoodModel from '../models/classMoodModel.js';
import classSessionModel from '../models/classSessionModel.js';
import accessLogModel from '../models/accessLogModel.js';
import sharedReportModel from '../models/sharedReportModel.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
import { removeFiles } from './storedFiles.js';
import {
    deleteClasses, deleteMoods, deleteScans, deleteSessions, forgetStudentInScans, removeMemberships, unenrolStudent,
} from './classCascade.js';

// Every place a student's id is stored. `field` is the path to the id inside the model
// (`collaborators.user` is inside an array of sub-documents).
//   how: 'delete'   the document belongs to this student alone, so it is deleted with them.
//   how: 'clear'    the id sits in something other people still use (a group, a message, a shared
//                   timetable): deleteAccount (utils/accountDeletion.js) sets it to null or pulls it.
//   how: 'transfer' the student owns something other people use: deleteAccount hands it to someone
//                   else or deletes it (groups, timetables).
//   cleanup         optional, for 'delete': runs instead of deleteMany when deleting needs more
//                   than removing rows (stored files must have their objects deleted too).
// deleteUserData only handles the 'delete' entries.
// A test checks that every `ref: 'user'` path in server/models/ is listed here, so a new
// collection can't be forgotten. Add the entry in the same change as the model.
export const USER_DATA = [
    { model: subjectModel, field: 'owner', how: 'delete' },
    { model: taskModel, field: 'owner', how: 'delete' },
    { model: reviewerModel, field: 'owner', how: 'delete' },
    { model: reviewerAttemptModel, field: 'user', how: 'delete' },
    { model: flashcardDeckModel, field: 'owner', how: 'delete' },
    { model: flashcardModel, field: 'owner', how: 'delete' },
    { model: aiRequestModel, field: 'user', how: 'delete' },
    { model: PSSResponse, field: 'user', how: 'delete' },
    { model: WHOResponse, field: 'user', how: 'delete' },
    { model: pushSubscriptionModel, field: 'user', how: 'delete' },
    { model: notificationModel, field: 'recipient', how: 'delete' },
    { model: friendModel, field: 'user', how: 'delete' },
    { model: feedbackModel, field: 'user', how: 'delete' },
    { model: fileModel, field: 'owner', how: 'delete', cleanup: (filter) => removeFiles(filter) },
    { model: fileFolderModel, field: 'owner', how: 'delete' },
    { model: fileUserDayModel, field: 'user', how: 'delete' },
    { model: workloadSnapshotModel, field: 'user', how: 'delete' },
    { model: faceReadingModel, field: 'user', how: 'delete' },
    // Admin access given to or taken from them.
    { model: adminChangeModel, field: 'target', how: 'delete' },
    // Faculty access given to or taken from them.
    { model: facultyChangeModel, field: 'target', how: 'delete' },
    // Classes they teach, with everything in them; the classes they're in, as if they left.
    { model: facultyClassModel, field: 'faculty', how: 'delete', cleanup: (filter) => deleteClasses(filter) },
    { model: classMemberModel, field: 'student', how: 'delete', cleanup: (filter) => removeMemberships(filter) },
    // Their enrolled face for class scans, as if they un-enrolled.
    { model: faceTemplateModel, field: 'user', how: 'delete', cleanup: ({ user }) => unenrolStudent(user) },
    // Class scan match tokens: the ones they made as a teacher, and the ones that name them (a token
    // naming them would let a photo with them clear be saved).
    { model: scanMatchModel, field: 'faculty', how: 'delete' },
    { model: scanMatchModel, field: 'matches.student', how: 'delete' },
    // Their rows in class scans, as if they withdrew (every photo they're clear in goes too); the scans
    // they took as a teacher, with results and photos.
    { model: classScanResultModel, field: 'student', how: 'delete', cleanup: ({ student }) => forgetStudentInScans(student) },
    { model: classScanModel, field: 'faculty', how: 'delete', cleanup: (filter) => deleteScans(filter) },
    // Class moods they saved as a teacher, with their photos. Nothing in them names a student, so a
    // student's deletion has nothing to forget there.
    { model: classMoodModel, field: 'faculty', how: 'delete', cleanup: (filter) => deleteMoods(filter) },
    // Class sessions they recorded as a teacher, with their photos. Nothing in them names a student. Their
    // videos never reached the server.
    { model: classSessionModel, field: 'faculty', how: 'delete', cleanup: (filter) => deleteSessions(filter) },
    // Face check reports they sent a teacher, and the ones sent to them as a teacher.
    { model: sharedReportModel, field: 'student', how: 'delete' },
    { model: sharedReportModel, field: 'faculty', how: 'delete' },
    // A member's own choices over a shared timetable (follow, hide, customize).
    { model: classChoiceModel, field: 'user', how: 'delete' },
    // Their own proposals to change a shared class.
    { model: classProposalModel, field: 'proposer', how: 'delete' },

    // Their notifications to others name them in the text, and friend rows on both sides go.
    { model: notificationModel, field: 'sender', how: 'delete' },
    { model: friendModel, field: 'friend', how: 'delete' },

    // The editor who decided someone else's proposal.
    { model: classProposalModel, field: 'decidedBy', how: 'clear' },
    // Admin access they gave or took from someone else: the record stays, without them.
    { model: adminChangeModel, field: 'actor', how: 'clear' },
    { model: facultyChangeModel, field: 'actor', how: 'clear' },
    // Access log rows (class scans and sent reports) stay, without the reader or the students they name.
    { model: accessLogModel, field: 'actor', how: 'clear' },
    { model: accessLogModel, field: 'subjects', how: 'clear' },
    // The template stays so groupmates can still add the task from an old message.
    { model: taskShareModel, field: 'createdBy', how: 'clear' },
    // Messages stay for the group, without a sender.
    { model: groupMessageModel, field: 'sender', how: 'clear' },
    { model: groupMessageModel, field: 'reactions.$*', how: 'clear' },
    { model: groupModel, field: 'admins', how: 'clear' },
    { model: groupModel, field: 'members', how: 'clear' },
    { model: groupModel, field: 'pinned.by', how: 'clear' },
    { model: groupModel, field: 'recentMessages.sender', how: 'clear' },
    // Group tasks belong to their group and stay with it, without their authors.
    { model: groupTaskModel, field: 'createdBy', how: 'clear' },
    { model: groupTaskModel, field: 'updatedBy', how: 'clear' },
    { model: groupTaskModel, field: 'completedBy', how: 'clear' },
    { model: scheduleModel, field: 'collaborators.user', how: 'clear' },
    { model: scheduleModel, field: 'activity.user', how: 'clear' },
    { model: userModel, field: 'friends', how: 'clear' },

    // A group passes to another member, or goes when nobody else is in it.
    { model: groupModel, field: 'admin', how: 'transfer' },
    // Group timetables move with their group; personal timetables are deleted.
    { model: scheduleModel, field: 'owner', how: 'transfer' },
];

export const deleteUserData = async (userId) => {
    const owned = USER_DATA.filter((entry) => entry.how === 'delete');
    await Promise.all(owned.map(({ model, field, cleanup }) => (
        cleanup ? cleanup({ [field]: userId }) : model.deleteMany({ [field]: userId })
    )));
};
