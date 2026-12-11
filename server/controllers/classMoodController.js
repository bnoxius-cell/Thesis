import facultyClassModel from '../models/facultyClassModel.js';
import classMoodModel, { MOOD_MOMENTS, MOOD_NOTE_MAX } from '../models/classMoodModel.js';
import {
    ENGINE_VERSION_PATTERN, MOOD_BANDS, MOOD_NOTICE_VERSION, moodCountsFrom, moodGapRefusal, totalCount,
} from '../utils/classMood.js';
import { hit } from '../utils/rateLimit.js';
import { isId, refusal, serverError } from '../utils/httpErrors.js';
import { NO_CLASS, claimMode, fail, ownClass, textFrom } from './classController.js';

// Anonymous class mood (plan 45). Teacher routes run behind requireFaculty and find readings only through
// the teacher's own class. The server only gets totals: no photo, face or student. It can't check that a
// photo was taken or the class told, so a reading is the teacher's own note, seen by nobody else.

const NO_READING = 'Reading not found.';
const SAVE_RATE = { limit: 5, windowMs: 60 * 1000 };
const LIST_LIMIT = 200;

// The reading a teacher sent: { fields } or a refusal.
const moodFieldsFrom = (body) => {
    if (body?.noticeConfirmed !== true) return refusal('Confirm that the class was told first.');
    if (body.noticeVersion !== MOOD_NOTICE_VERSION) {
        return refusal('Reload the page to see the latest wording, then confirm again.');
    }
    if (!MOOD_MOMENTS.includes(body.moment)) return refusal('Choose when the photo was taken.');
    const note = textFrom(body.note, { label: 'note', max: MOOD_NOTE_MAX, required: false, allowEmpty: true });
    if (note.error) return refusal(note.error);
    if (typeof body.engineVersion !== 'string' || !ENGINE_VERSION_PATTERN.test(body.engineVersion)) {
        return refusal('Reload the page and take the photo again.');
    }
    const checked = moodCountsFrom(body.counts);
    if (checked.error) return checked;
    const { moment, noticeVersion, engineVersion } = body;
    return { fields: { moment, note: note.value ?? '', counts: checked.counts, noticeVersion, engineVersion } };
};

const moodView = ({ _id, createdAt, moment, note, counts }) => ({
    id: String(_id),
    createdAt,
    moment,
    note,
    counts: Object.fromEntries(MOOD_BANDS.map((band) => [band, counts[band]])),
    total: totalCount(counts),
});

// POST /api/classes/teaching/:id/moods { noticeConfirmed, noticeVersion, moment, note?, counts,
// engineVersion }: keeps one reading's totals.
export const saveMood = async (req, res) => {
    if (!hit(`class-mood:${req.faculty._id}`, SAVE_RATE).ok) {
        return fail(res, 429, 'Too many readings. Wait a minute and try again.');
    }
    const { fields, error, status } = moodFieldsFrom(req.body);
    if (error) return fail(res, status, error);
    try {
        const found = await ownClass(req, req.params.id);
        if (!found) return fail(res, 404, NO_CLASS);
        const gap = moodGapRefusal(found.lastScanAt);
        if (gap) return res.status(409).json(gap);
        if (!(await claimMode(found._id, req.faculty._id, { field: 'lastMoodAt', other: 'lastScanAt' }))) {
            const current = await ownClass(req, req.params.id);
            if (!current) return fail(res, 404, NO_CLASS);
            return res.status(409).json(moodGapRefusal(current.lastScanAt));
        }
        const mood = await classMoodModel.create({ class: found._id, faculty: req.faculty._id, ...fields });
        const { matchedCount } = await facultyClassModel.updateOne({ _id: found._id }, { $max: { lastMoodAt: mood.createdAt } });
        // The class was deleted while this was saving.
        if (!matchedCount) {
            await classMoodModel.deleteOne({ _id: mood._id });
            return fail(res, 404, NO_CLASS);
        }
        res.status(201).json({ success: true, mood: moodView(mood) });
    } catch (err) {
        serverError(res, 'Saving a class mood failed', err);
    }
};

// GET /api/classes/teaching/:id/moods: the class's readings, newest first.
export const listMoods = async (req, res) => {
    try {
        const found = await ownClass(req, req.params.id);
        if (!found) return fail(res, 404, NO_CLASS);
        const moods = await classMoodModel.find({ class: found._id }).sort({ createdAt: -1 }).limit(LIST_LIMIT).lean();
        res.json({ success: true, moods: moods.map(moodView) });
    } catch (error) {
        serverError(res, 'Loading class moods failed', error);
    }
};

// A route on one of the teacher's own readings: `handler(req, res, mood)` runs only when the class is
// theirs and the reading is in it; anything else answers 404.
const onOwnMood = (handler, label) => async (req, res) => {
    try {
        const found = await ownClass(req, req.params.id);
        const mood = found && isId(req.params.moodId)
            ? await classMoodModel.findOne({ _id: req.params.moodId, class: found._id }).lean()
            : null;
        if (!mood) return fail(res, 404, NO_READING);
        await handler(req, res, mood);
    } catch (error) {
        serverError(res, label, error);
    }
};

// GET /api/classes/teaching/:id/moods/:moodId
export const getMood = onOwnMood(
    (req, res, mood) => res.json({ success: true, mood: moodView(mood) }),
    'Loading a class mood failed',
);

// DELETE /api/classes/teaching/:id/moods/:moodId. The class's gap stays: the teacher already saw it.
export const removeMood = onOwnMood(async (req, res, mood) => {
    await classMoodModel.deleteOne({ _id: mood._id });
    res.json({ success: true });
}, 'Deleting a class mood failed');
