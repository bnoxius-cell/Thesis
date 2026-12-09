import groupModel from '../models/groupMode.js';
import groupMessageModel from '../models/groupMessageModel.js';
import groupTaskModel from '../models/groupTaskModel.js';
import scheduleModel from '../models/scheduleModel.js';
import { forgetTimetables } from './classChoices.js';

// Deletes a group with its timetable, messages and tasks. `extra` narrows which group may go (deleteGroup
// passes the owner). Returns the deleted group, or null when none matched, in which case nothing is touched.
export const removeGroupData = async (groupId, extra = {}) => {
    if (!(await groupModel.exists({ _id: groupId, ...extra }))) return null;
    // The timetable goes before the group, so a failure in between leaves a group without a timetable,
    // never a timetable that still lets the members in. One made in between is caught by the second
    // delete below (and by syncGroupTimetable, which drops a timetable whose group is gone).
    await forgetTimetables(await scheduleModel.distinct('_id', { group: groupId }));
    await scheduleModel.deleteMany({ group: groupId });
    const group = await groupModel.findOneAndDelete({ _id: groupId, ...extra });
    if (!group) return null;
    await Promise.all([
        groupMessageModel.deleteMany({ group: group._id }),
        groupTaskModel.deleteMany({ group: group._id }),
        scheduleModel.deleteMany({ group: group._id }),
    ]);
    return group;
};
