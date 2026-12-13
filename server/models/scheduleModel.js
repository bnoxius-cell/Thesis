import mongoose from 'mongoose';

export const SCHEDULE_THEMES = ['classic', 'cute', 'ocean', 'matcha', 'notebook', 'midnight'];
export const MAX_ENTRIES = 80;
// One main schedule plus a few extras (gym, gaming, a second course load).
export const MAX_OWNED_SCHEDULES = 5;
export const ENTRY_KINDS = ['class', 'activity', 'exam', 'event'];
// Data URLs are stored inline, so this cap (plus MAX_ENTRIES) keeps a schedule
// comfortably under Mongo's 16MB document limit. The client shrinks pictures well below it.
export const MAX_IMAGE_LENGTH = 100 * 1024;
// Every schedule uses Philippine public holidays. Students can still add or remove days off.
export const HOLIDAY_COUNTRY = 'PH';
export const MAX_MEETING_URL = 300;

export const entrySchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true, maxlength: 80 },
    // Classes and exams in a timetable the student owns: the subject it belongs to. Other members never
    // see this id (the server swaps in their own subject, see utils/entrySubjects.js).
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'subject', default: null },
    kind: { type: String, enum: ENTRY_KINDS, default: 'class' },
    // Exams only: hours the student wants to set aside to prepare. The dashboard turns them
    // into study work due on the exam date.
    prepHours: { type: Number, default: 0, min: 0, max: 40 },
    // Recurring entries use `days` (0 = Sunday ... 6 = Saturday, same as Date#getDay).
    // One-off entries use `date` instead. Dates are plain 'YYYY-MM-DD' strings so
    // time zones can't shift them onto the wrong day.
    days: { type: [Number], default: [] },
    date: { type: String, default: '' },
    startDate: { type: String, default: '' },
    endDate: { type: String, default: '' },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    location: { type: String, default: '', maxlength: 80 },
    // Online classes: a Google Meet, Zoom, Teams or other https link, shown as a Join button.
    meetingUrl: { type: String, default: '', maxlength: MAX_MEETING_URL },
    notes: { type: String, default: '', maxlength: 300 },
    color: { type: String, default: '' },
    icon: { type: String, default: '' },
    image: { type: String, default: '' },
    skipOnHoliday: { type: Boolean, default: true },
    // Set on a member's own copy of a class from a timetable shared with them ("Customize mine"): the shared
    // class's entry id. Only a marked copy is ever reused or removed for that class (utils/classChoices.js), so a
    // class the student added themselves is never taken for one.
    copyOf: { type: mongoose.Schema.Types.ObjectId, default: null },
});

// What a copy or a shared snapshot of an entry carries over. The subject, picture and `copyOf` stay behind.
export const PLAIN_ENTRY_FIELDS = [
    'title', 'kind', 'days', 'date', 'startDate', 'endDate', 'startTime', 'endTime',
    'location', 'meetingUrl', 'notes', 'color', 'icon', 'skipOnHoliday', 'prepHours',
];

const holidayOverrideSchema = new mongoose.Schema({
    date: { type: String, required: true },
    // 'holiday' marks (or renames) a day off, 'workday' hides a fetched holiday.
    state: { type: String, enum: ['holiday', 'workday'], required: true },
    name: { type: String, default: '', maxlength: 80 },
}, { _id: false });

// 'viewer' can look and copy. 'editor' changes the one shared schedule for everybody on it,
// and every member is told what changed.
const collaboratorSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    role: { type: String, enum: ['viewer', 'editor'], default: 'viewer' },
    // Whether this member's dashboard counts the shared schedule in their own workload.
    countInWorkload: { type: Boolean, default: false },
}, { _id: false });

export const MAX_ACTIVITY = 40;
// Who changed what, newest last. Capped so a busy class schedule can't grow the document.
const activitySchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'user' },
    userName: { type: String, default: '' },
    summary: { type: String, required: true, maxlength: 200 },
    at: { type: Date, default: Date.now },
});

const scheduleSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true, maxlength: 80 },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    theme: { type: String, enum: SCHEDULE_THEMES, default: 'classic' },
    entries: [entrySchema],
    holidayOverrides: [holidayOverrideSchema],
    collaborators: [collaboratorSchema],
    activity: [activitySchema],
    shareCode: { type: String, unique: true, sparse: true, uppercase: true },
    shareRole: { type: String, enum: ['viewer', 'editor'], default: 'viewer' },
    // Like Google Docs: when on, editors can also add people, change roles and manage the code.
    // Only the owner can flip it, make the schedule private, or delete it.
    editorsCanShare: { type: Boolean, default: false },
    // The one schedule the whole app is based on. Every user with a schedule has exactly one.
    // Other schedules are extras that are checked against it.
    isMain: { type: Boolean, default: false },
    // Extras only: whether the dashboard counts this timetable when it works out the workload.
    // The main schedule always counts.
    countInWorkload: { type: Boolean, default: true },
    // Where copied entries came from ('schedule:<id>' for a share code, 'message:<id>' for a
    // group chat share), so the chat can show "already added" instead of offering it again.
    importedFrom: { type: [String], default: [] },
    // Set on a group's timetable (one per group): the group owner owns it and every other member is a
    // collaborator kept in step with the group (utils/groupPlan.js). It is never anyone's personal timetable.
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'group', default: null },
}, { timestamps: true });

// One main per owner, enforced by the database so two requests creating a first timetable at once
// can't both end up with one.
scheduleSchema.index({ owner: 1 }, { unique: true, partialFilterExpression: { isMain: true } });
// Chat cards count which members have copied from them. `_id` second, so unsorted reads stay in creation order.
scheduleSchema.index({ owner: 1, _id: 1 });
// One timetable per group. Partial rather than sparse: a sparse index still holds every `group: null`.
scheduleSchema.index({ group: 1 }, { unique: true, partialFilterExpression: { group: { $type: 'objectId' } } });

// The timetables that are the student's own: the ones they own, minus any group timetable they own as the
// group's owner. `{ group: null }` also matches timetables saved before the field existed.
export const personalTimetables = (userId) => ({ owner: userId, group: null });

export default mongoose.models.schedule || mongoose.model('schedule', scheduleSchema);
