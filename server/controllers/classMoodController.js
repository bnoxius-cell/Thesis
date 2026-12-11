import facultyClassModel from '../models/facultyClassModel.js';
import classMoodModel, { MOOD_MOMENTS, MOOD_NOTE_MAX } from '../models/classMoodModel.js';
import accessLogModel from '../models/accessLogModel.js';
import {
    ENGINE_VERSION_PATTERN, MOOD_BANDS, MOOD_NOTICE_VERSION, moodCountsFrom, moodGapRefusal, totalCount,
} from '../utils/classMood.js';
import { PHOTO_DAYS } from '../utils/classScan.js';
import { deleteMoods } from '../utils/classCascade.js';
import { photoKeptUntil, sendClassPhotoLink } from '../utils/classScanReports.js';
import { filesAvailability } from '../utils/fileLimits.js';
import { sendFileError } from '../utils/fileResponse.js';
import { removeFiles, storeFile } from '../utils/storedFiles.js';
import { isId, refusal, serverError } from '../utils/httpErrors.js';
import { NO_CLASS, claimMode, fail, ownClass, textFrom } from './classController.js';

// Anonymous class mood (plans 45 and 46). Teacher routes run behind requireFaculty and find readings only
// through the teacher's own class. The server gets the totals and the plain photo, which it keeps
// PHOTO_DAYS; never a face, a per-face reading or a student. It can't check that the class was told or that
// the totals match the photo, so a reading is the teacher's own note, seen by nobody else.

const NO_READING = 'Reading not found.';
const RELOAD = 'Reload the page and take the photo again.';
const LIST_LIMIT = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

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
        return refusal(RELOAD);
    }
    const checked = moodCountsFrom(body.counts);
    if (checked.error) return checked;
    const { moment, noticeVersion, engineVersion } = body;
    return { fields: { moment, note: note.value ?? '', counts: checked.counts, noticeVersion, engineVersion } };
};

// The upload's `reading` field is the JSON of the reading. Multer fields are strings, so nothing (least of
// all noticeConfirmed) is taken from a field of its own.
const readingFrom = (body) => {
    try {
        return moodFieldsFrom(JSON.parse(body?.reading));
    } catch {
        return refusal(RELOAD);
    }
};

const moodView = (mood) => ({
    id: String(mood._id),
    createdAt: mood.createdAt,
    moment: mood.moment,
    note: mood.note,
    counts: Object.fromEntries(MOOD_BANDS.map((band) => [band, mood.counts[band]])),
    total: totalCount(mood.counts),
    photoKeptUntil: photoKeptUntil(mood),
    photoDeleted: Boolean(mood.photoDeletedAt),
});

// The reading's row and its photo (unless files are off). If storing fails, what was already written is
// taken back, so a failed save leaves nothing behind.
const storeMood = async ({ teacherId, classId, fields, photo }) => {
    const mood = await classMoodModel.create({ class: classId, faculty: teacherId, ...fields });
    let file = null;
    try {
        if (filesAvailability().on) {
            file = await storeFile({
                ownerId: teacherId,
                scope: 'classMood',
                refs: { mood: mood._id },
                file: { buffer: photo.buffer, name: 'class-mood.jpg', ext: 'jpg', mimeType: 'image/jpeg', width: photo.width, height: photo.height },
                now: mood.createdAt,
            });
            mood.photo = file._id;
            mood.photoExpiresAt = new Date(mood.createdAt.getTime() + PHOTO_DAYS * DAY_MS);
            await mood.save();
        }
        return mood;
    } catch (error) {
        if (file) await removeFiles({ _id: file._id });
        await deleteMoods({ _id: mood._id });
        throw error;
    }
};

// POST /api/classes/teaching/:id/moods (multipart: photo, the JPEG; reading, the JSON of { noticeConfirmed,
// noticeVersion, moment, note?, counts, engineVersion }; see utils/classScanUpload.js): keeps one reading's
// totals and its photo. A refused reading writes nothing.
export const saveMood = async (req, res) => {
    const { fields, error, status } = readingFrom(req.body);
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
        const mood = await storeMood({ teacherId: req.faculty._id, classId: found._id, fields, photo: req.classPhoto });
        const { matchedCount } = await facultyClassModel.updateOne({ _id: found._id }, { $max: { lastMoodAt: mood.createdAt } });
        // The class was deleted while this was saving.
        if (!matchedCount) {
            // The deletion may have read the reading before its photo was on it.
            if (mood.photo) await removeFiles({ _id: mood.photo });
            await deleteMoods({ _id: mood._id });
            return fail(res, 404, NO_CLASS);
        }
        res.status(201).json({
            success: true,
            mood: moodView(mood),
            photoSaved: Boolean(mood.photo),
            ...(!mood.photo && { message: "Files are off right now, so the photo wasn't kept. The totals were saved." }),
        });
    } catch (err) {
        sendFileError(res, err, 'Saving a class mood failed');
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

// POST /api/classes/teaching/:id/moods/:moodId/photo-link: one short-lived link, logged. Only the teacher
// gets here: admins can't open class mood photos (plan 46 Q1).
export const getMoodPhotoLink = onOwnMood((req, res, mood) => sendClassPhotoLink(res, {
    doc: mood,
    scope: 'classMood',
    refKey: 'mood',
    actor: req.faculty._id,
    log: () => accessLogModel.create({
        actor: req.faculty._id, actorRole: 'faculty', action: 'moodPhoto', class: mood.class, mood: mood._id, subjects: [],
    }),
    noPhoto: 'This reading has no photo.',
    failed: 'Making a class mood photo link failed',
}), 'Loading a class mood failed');

// DELETE /api/classes/teaching/:id/moods/:moodId, with its photo. The class's gap stays: the teacher
// already saw it.
export const removeMood = onOwnMood(async (req, res, mood) => {
    await deleteMoods({ _id: mood._id });
    res.json({ success: true });
}, 'Deleting a class mood failed');
