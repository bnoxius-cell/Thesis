import mongoose from 'mongoose';
import userModel from '../models/userModel.js';
import groupModel from '../models/groupMode.js';
import groupMessageModel from '../models/groupMessageModel.js';
import groupTaskModel from '../models/groupTaskModel.js';
import scheduleModel, { personalTimetables } from '../models/scheduleModel.js';
import classProposalModel, { closeProposals } from '../models/classProposalModel.js';
import taskShareModel from '../models/taskShareModel.js';
import { pullUserReactions } from './chatCascade.js';
import { removeGroupData } from './groupCascade.js';
import { syncGroupTimetable } from './groupPlan.js';
import { forgetTimetables } from './classChoices.js';
import { sameId, isOwner } from './groupRoles.js';
import { notify } from './notify.js';
import { groupLink } from './appLinks.js';
import { deleteUserData } from './userData.js';

// Deletes a student's account: everything that is theirs alone goes, their id is taken out of things other
// people still use, and groups they own pass to someone else (USER_DATA in utils/userData.js lists every
// place). No transaction: each step finds its work by the student's id, so running it again on a
// half-deleted account finishes the job, and the user document goes last so they can sign in and retry.
// Nothing sent to others names them, so every notification here has no sender.

// The group's next owner: the first other admin still in the group, else the earliest other member.
const nextOwner = (group, id) => {
    const others = group.members.filter((member) => !sameId(member, id));
    return (group.admins || []).find((admin) => !sameId(admin, id) && others.some((member) => sameId(member, admin)))
        ?? others[0];
};

// The timetable moves before the group, so a run that stops in between is finished by the next one (which
// still finds the student as the group's owner) instead of leaving the timetable with a deleted owner.
const handOverGroup = async (group, id, newOwner) => {
    const timetable = await scheduleModel.findOneAndUpdate(
        { group: group._id, owner: id },
        { $set: { owner: newOwner } },
        { returnDocument: 'after' },
    ).select('_id').lean();
    // An owner doesn't propose changes to their own timetable.
    if (timetable) await closeProposals({ schedule: timetable._id, proposer: newOwner });

    const { modifiedCount } = await groupModel.updateOne(
        { _id: group._id, admin: id },
        { $set: { admin: newOwner }, $pull: { admins: { $in: [id, newOwner] }, members: id } },
    );
    await syncGroupTimetable(group._id);
    if (!modifiedCount) return;
    await notify({
        recipients: [newOwner],
        sender: null,
        type: 'group_member',
        title: group.name,
        message: "You're now the owner of this group. Its previous owner deleted their account.",
        link: groupLink(group._id),
        group: group._id,
    });
};

const leaveGroup = async (group, id) => {
    await groupModel.updateOne({ _id: group._id }, { $pull: { members: id, admins: id } });
    await syncGroupTimetable(group._id);
};

// One group at a time, so each handover reads the group as the previous step left it.
const leaveGroups = async (id) => {
    const groups = await groupModel.find({ $or: [{ members: id }, { admins: id }, { admin: id }] })
        .select('name admin admins members').lean();
    for (const group of groups) {
        if (!isOwner(group, id)) {
            await leaveGroup(group, id);
            continue;
        }
        const newOwner = nextOwner(group, id);
        if (newOwner) await handOverGroup(group, id, newOwner);
        else await removeGroupData(group._id);
    }
};

// Messages and tasks stay for the group, without their author.
const clearGroupTraces = async (id) => {
    await Promise.all([
        groupMessageModel.updateMany({ sender: id }, { $set: { sender: null }, $unset: { 'schedule.ownerName': '' } }),
        ...['createdBy', 'updatedBy', 'completedBy'].map((field) => (
            groupTaskModel.updateMany({ [field]: id }, { $set: { [field]: null } })
        )),
        groupModel.updateMany({ 'pinned.by': id }, { $set: { 'pinned.by': null } }),
        groupModel.updateMany({ 'recentMessages.sender': id }, { $pull: { recentMessages: { sender: id } } }),
    ]);
};

// Their own shared timetables go for everyone on them (those people are told; copies they made stay theirs).
// Group timetables were handed over with their group before this runs.
const deletePersonalTimetables = async (id) => {
    const timetables = await scheduleModel.find(personalTimetables(id)).select('title collaborators').lean();
    if (!timetables.length) return;
    for (const { title, collaborators } of timetables.filter((timetable) => timetable.collaborators.length)) {
        await notify({
            recipients: collaborators.map((collaborator) => collaborator.user),
            sender: null,
            type: 'schedule_change',
            title: 'A shared schedule was deleted',
            message: `"${title}" was deleted because its owner deleted their account. Any copy you made is still yours.`,
        });
    }
    const ids = timetables.map((timetable) => timetable._id);
    await forgetTimetables(ids);
    await scheduleModel.deleteMany({ _id: { $in: ids } });
};

const leaveSchedules = async (id) => {
    await deletePersonalTimetables(id);
    await Promise.all([
        scheduleModel.updateMany({ 'collaborators.user': id }, { $pull: { collaborators: { user: id } } }),
        scheduleModel.updateMany(
            { 'activity.user': id },
            { $set: { 'activity.$[line].user': null, 'activity.$[line].userName': '' } },
            { arrayFilters: [{ 'line.user': id }] },
        ),
    ]);
};

const clearOtherTraces = async (id) => {
    await Promise.all([
        classProposalModel.updateMany({ decidedBy: id }, { $set: { decidedBy: null } }),
        taskShareModel.updateMany({ createdBy: id }, { $set: { createdBy: null } }),
        userModel.updateMany({ friends: id }, { $pull: { friends: id } }),
    ]);
};

export const deleteAccount = async (userId) => {
    // Pipeline updates and $pull on ObjectId arrays only match a real ObjectId.
    const id = new mongoose.Types.ObjectId(String(userId));
    // Reactions are found through the groups the student is in, so this runs before they leave them.
    await pullUserReactions(id);
    await leaveGroups(id);
    await clearGroupTraces(id);
    await leaveSchedules(id);
    await clearOtherTraces(id);
    await deleteUserData(id);
    await userModel.deleteOne({ _id: id });
};
