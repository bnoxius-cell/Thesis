import scheduleModel, { personalTimetables, PLAIN_ENTRY_FIELDS } from '../../models/scheduleModel.js';
import { manilaDay } from '../activity.js';
import { isId, refusal } from '../httpErrors.js';
import { notFound } from './notFound.js';

export const type = 'event';
export const bodyKey = 'entry';
export const fields = ['event'];
export const copies = [scheduleModel, 'importedFrom'];

const SHAREABLE_KINDS = ['exam', 'event'];

// One exam or one-off event from your own personal timetables, today or later.
export const build = async (userId, { scheduleId, entryId }) => {
    const schedule = isId(scheduleId) && isId(entryId)
        ? await scheduleModel.findOne({ _id: scheduleId, ...personalTimetables(userId) })
        : null;
    const entry = schedule?.entries.id(entryId);
    if (!entry) return notFound('Exam or event');
    if (!SHAREABLE_KINDS.includes(entry.kind) || !entry.date) return refusal('Only one-off exams and events can be shared.');
    if (entry.date < manilaDay()) return refusal('That date has passed.');

    const plain = entry.toObject();
    return {
        fields: {
            type,
            // Keeps the entry's id: adding it from the card selects it by that.
            event: { _id: plain._id, ...Object.fromEntries(PLAIN_ENTRY_FIELDS.map((key) => [key, plain[key]])) },
        },
    };
};

export const texts = ({ event }) => [event.title, event.location, event.notes];

export const notice = (message) => ({
    type: 'group_share',
    what: message.event.kind === 'exam' ? 'an exam' : 'an event',
    title: message.event.title,
});
