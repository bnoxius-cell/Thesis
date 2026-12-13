import scheduleModel, { personalTimetables } from '../../models/scheduleModel.js';
import { isId, refusal } from '../httpErrors.js';
import { notFound } from './notFound.js';

export const type = 'schedule';
export const bodyKey = 'scheduleId';
export const fields = ['schedule'];
export const copies = [scheduleModel, 'importedFrom'];

// Only your own personal schedules can be posted, so a viewer can't re-share someone else's, and a
// group's timetable stays in the group's plan instead of becoming a chat card.
export const build = async (userId, scheduleId) => {
    const schedule = isId(scheduleId)
        ? await scheduleModel.findOne({ _id: scheduleId, ...personalTimetables(userId) }).populate('owner', 'name')
        : null;
    if (!schedule) return notFound('Schedule');
    if (!schedule.entries.length) return refusal('That schedule is empty. Add a class first.');
    return {
        fields: {
            type,
            schedule: {
                title: schedule.title,
                ownerName: schedule.owner?.name || '',
                theme: schedule.theme,
                // Pictures stay out of chat: they are the heavy part and not needed to copy a week.
                entries: schedule.entries.map((e) => ({ ...e.toObject(), _id: undefined, copyOf: undefined, subject: undefined, image: '' })),
            },
        },
    };
};

export const texts = ({ schedule }) => [
    schedule.title, ...(schedule.entries || []).flatMap((e) => [e.title, e.location]),
];

export const notice = (message) => ({ type: 'group_schedule', what: 'a schedule', title: message.schedule.title });
