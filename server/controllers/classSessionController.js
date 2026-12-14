import facultyClassModel from '../models/facultyClassModel.js';
import classSessionModel, { SUMMARY_PROJECTION } from '../models/classSessionModel.js';
import accessLogModel from '../models/accessLogModel.js';
import {
    MAX_PHOTOS, PHOTO_INTERVALS, SESSION_NOTE_MAX, SESSION_NOTICE_VERSION, endOf, photoSampleFrom, totalsOf,
} from '../utils/classSession.js';
import { ENGINE_VERSION_PATTERN, sessionGapRefusal } from '../utils/classMood.js';
import { PHOTO_DAYS } from '../utils/classScan.js';
import { endSession, endStale } from '../utils/classSessionEnd.js';
import { deleteSessionPhoto, deleteSessions } from '../utils/classCascade.js';
import { PHOTO_EXPIRED, sendClassPhotoLink } from '../utils/classScanReports.js';
import { filesAvailability } from '../utils/fileLimits.js';
import { sendFileError } from '../utils/fileResponse.js';
import { removeFiles, storeFile } from '../utils/storedFiles.js';
import { hit } from '../utils/rateLimit.js';
import { isId, refusal, serverError } from '../utils/httpErrors.js';
import { NO_CLASS, claimMode, fail, ownClass, textFrom } from './classController.js';

// Class sessions (plans 47 and 51). Teacher routes run behind requireFaculty and find sessions only
// through the teacher's own class. The server gets up to MAX_PHOTOS photos, the face counts of each and
// the note; never a per-face reading or a student. It can't check that the class was told or that the
// counts came from the photo, so a session is the teacher's own note, seen by nobody else.

const NO_SESSION = 'Class session not found.';
const RELOAD = 'Reload the page and try again.';
const NOTHING_TO_CHANGE = 'Nothing to change.';
const TOO_MANY = 'Too many tries. Wait a minute and try again.';
const PHOTO_GONE = "This photo isn't kept any more.";
const FILES_OFF = "Files are off right now, so the photo wasn't kept. The counts were saved.";
const LIST_LIMIT = 200;
const DAY_MS = 24 * 60 * 60 * 1000;
const DUPLICATE_KEY = 11000;
const START_RATE = { limit: 5, windowMs: 60 * 1000 };

const ALREADY_RECORDING = {
    success: false, code: 'already_recording', message: 'You already have a class session running. Stop it first.',
};
const SESSION_ENDED = { success: false, code: 'session_ended', message: 'This class session has already ended.' };
const PHOTOS_FULL = { success: false, code: 'photos_full', message: `This session already has ${MAX_PHOTOS} photos.` };
const RETRY = { success: false, code: 'retry', message: 'Send the photo again.' };

const noteFrom = (value) => textFrom(value, { label: 'note', max: SESSION_NOTE_MAX, required: false, allowEmpty: true });

// The start a teacher sent: { fields } or a refusal.
const startFieldsFrom = (body) => {
    if (body?.noticeConfirmed !== true) return refusal('Confirm that your class knows first.');
    if (body.noticeVersion !== SESSION_NOTICE_VERSION) {
        return refusal('Reload the page to see the latest wording, then confirm again.');
    }
    const note = noteFrom(body.note);
    if (note.error) return refusal(note.error);
    const { noticeVersion, engineVersion, intervalSeconds } = body;
    if (typeof engineVersion !== 'string' || !ENGINE_VERSION_PATTERN.test(engineVersion)) return refusal(RELOAD);
    if (!PHOTO_INTERVALS.includes(intervalSeconds)) return refusal(RELOAD);
    return { fields: { note: note.value ?? '', noticeVersion, engineVersion, intervalSeconds } };
};

// Without the samples; reportView adds them. `session` is loaded with at least SUMMARY_PROJECTION. A
// session recorded as video has no intervalSeconds.
const sessionView = (session) => {
    const photoCount = session.samples.filter(({ photo }) => photo).length;
    return {
        id: String(session._id),
        classId: String(session.class),
        startedAt: session.startedAt,
        endedAt: session.endedAt,
        state: session.state,
        endReason: session.endReason,
        seconds: session.lastT ?? 0,
        note: session.note,
        sampleCount: session.sampleCount,
        totals: session.totals,
        intervalSeconds: session.intervalSeconds ?? null,
        photoCount,
        photosKeptUntil: photoCount ? session.photoExpiresAt : null,
    };
};

const sampleView = ({ photo, photoDeletedAt, ...counts }) => ({
    ...counts, photoId: photo ? String(photo) : null, photoDeleted: Boolean(photoDeletedAt),
});

const reportView = (session) => ({ ...sessionView(session), samples: session.samples.map(sampleView) });

// The id of the session's photo called `photoId`, or null when no sample holds it.
const heldPhoto = (session, photoId) => (
    session.samples.find(({ photo }) => photo && String(photo) === photoId)?.photo ?? null
);

// The teacher's own session in their own class, or null (also for a malformed id).
const ownSession = async (req, { allSamples }) => {
    const found = await ownClass(req, req.params.id);
    if (!found || !isId(req.params.sessionId)) return null;
    const query = classSessionModel.findOne({ _id: req.params.sessionId, class: found._id });
    return (allSamples ? query : query.select(SUMMARY_PROJECTION)).lean();
};

// A route on one of the teacher's own sessions: `handler(req, res, session)` runs only when the class is
// theirs and the session is in it; anything else answers 404. See SUMMARY_PROJECTION for `allSamples`.
const onOwnSession = (handler, label, { allSamples = false } = {}) => async (req, res) => {
    try {
        const session = await ownSession(req, { allSamples });
        if (!session) return fail(res, 404, NO_SESSION);
        await handler(req, res, session);
    } catch (error) {
        serverError(res, label, error);
    }
};

// A new recording session, or the 409 body when one of this teacher's is still live.
const createSession = async (fields) => {
    try {
        return { session: await classSessionModel.create(fields) };
    } catch (error) {
        // Two starts at the same moment: the unique index keeps one.
        if (error?.code === DUPLICATE_KEY) return { conflict: ALREADY_RECORDING };
        throw error;
    }
};

// POST /api/classes/teaching/:id/sessions { noticeConfirmed, noticeVersion, engineVersion,
// intervalSeconds, note? }: records the teacher's "my class knows" confirm with the server's time and
// claims the class's gap. A session this teacher left running (a closed tab) is ended first. The device
// opens the camera only after this answers 201.
export const startSession = async (req, res) => {
    if (!hit(`class-session-start:${req.faculty._id}`, START_RATE).ok) return fail(res, 429, TOO_MANY);
    const { fields, error, status } = startFieldsFrom(req.body);
    if (error) return fail(res, status, error);
    try {
        const teacherId = req.faculty._id;
        const found = await ownClass(req, req.params.id);
        if (!found) return fail(res, 404, NO_CLASS);
        const now = new Date();
        await endStale({ faculty: teacherId }, now);
        // Claimed before the live session is ended, so a refused start leaves it running.
        if (!(await claimMode(found._id, teacherId, { field: 'lastMoodAt', other: 'lastScanAt' }, now))) {
            const current = await ownClass(req, req.params.id);
            if (!current) return fail(res, 404, NO_CLASS);
            return res.status(409).json(sessionGapRefusal(current.lastScanAt));
        }
        const live = await classSessionModel.findOne({ faculty: teacherId, state: 'recording' }).select('_id startedAt lastSampleAt').lean();
        if (live) await endSession(live, { endReason: 'stopped', endedAt: live.lastSampleAt ?? live.startedAt });
        const { session, conflict } = await createSession({
            class: found._id,
            faculty: teacherId,
            ...fields,
            noticeConfirmedAt: now,
            startedAt: now,
            photoExpiresAt: new Date(now.getTime() + PHOTO_DAYS * DAY_MS),
        });
        if (conflict) return res.status(409).json(conflict);
        // The class was deleted while this was starting.
        if (!(await facultyClassModel.exists({ _id: found._id }))) {
            await deleteSessions({ _id: session._id });
            return fail(res, 404, NO_CLASS);
        }
        res.status(201).json({ success: true, session: sessionView(session.toObject()) });
    } catch (err) {
        serverError(res, 'Starting a class session failed', err);
    }
};

// The upload's `sample` field is the JSON of the photo's counts. Multer fields are strings, so nothing is
// taken from fields of their own. Answers undefined when it isn't JSON.
const sampleFieldOf = (body) => {
    try {
        return JSON.parse(body?.sample);
    } catch {
        return undefined;
    }
};

// The file row of one session photo.
const storePhoto = (session, photo, now) => storeFile({
    ownerId: session.faculty,
    scope: 'classSession',
    refs: { session: session._id },
    file: { buffer: photo.buffer, name: 'class-session.jpg', ext: 'jpg', mimeType: 'image/jpeg', width: photo.width, height: photo.height },
    now,
});

// Adds the sample only if the session is as it was read, so photos sent at the same moment can't pass
// MAX_PHOTOS. Answers the row, or null when it moved on (or is gone).
const pushSample = (session, sample, photoId, now) => {
    const addTotals = Object.entries(totalsOf([sample])).map(([band, sum]) => [`totals.${band}`, sum]);
    return classSessionModel.findOneAndUpdate(
        { _id: session._id, state: 'recording', lastT: session.lastT, sampleCount: { $lt: MAX_PHOTOS } },
        {
            $push: { samples: { ...sample, photo: photoId } },
            $inc: { sampleCount: 1, ...Object.fromEntries(addTotals) },
            $set: { lastT: sample.t, lastSampleAt: now },
        },
        { returnDocument: 'after' },
    ).select('lastT sampleCount').lean();
};

// A photo that matched no session when it was stored: it ended, filled up or was deleted meanwhile, or
// another photo got in first.
const refusePhoto = async (res, sessionId) => {
    const current = await classSessionModel.findById(sessionId).select('state sampleCount').lean();
    if (!current) return fail(res, 404, NO_SESSION);
    if (current.state === 'ended') return res.status(409).json(SESSION_ENDED);
    if (current.sampleCount >= MAX_PHOTOS) return res.status(409).json(PHOTOS_FULL);
    return res.status(409).json(RETRY);
};

// Stores the photo (unless files are off), then its sample. A photo whose sample isn't stored is removed.
// Answers { stored, photoId }, `stored` null when the session moved on.
const keepPhoto = async (session, sample, photo, now) => {
    const file = filesAvailability().on ? await storePhoto(session, photo, now) : null;
    const photoId = file?._id ?? null;
    let stored = null;
    try {
        stored = await pushSample(session, sample, photoId, now);
    } finally {
        if (file && !stored) await removeFiles({ _id: file._id });
    }
    return { stored, photoId };
};

// POST /api/classes/teaching/:id/sessions/:sessionId/photos (multipart: photo, the JPEG; sample, the JSON
// of { t, relaxed, neutral, tense, unsure, smiling }; see utils/classScanUpload.js): keeps one photo and
// its counts, at most MAX_PHOTOS a session. A refused photo writes nothing.
export const addPhoto = onOwnSession(async (req, res, session) => {
    const value = sampleFieldOf(req.body);
    if (value === undefined) return fail(res, 400, RELOAD);
    // A session recorded as video takes no photos.
    if (session.state === 'ended' || !session.intervalSeconds) return res.status(409).json(SESSION_ENDED);
    const now = new Date();
    const { sample, repeat, error, status } = photoSampleFrom(value, {
        lastT: session.lastT,
        elapsedSeconds: (now - session.startedAt) / 1000,
        intervalSeconds: session.intervalSeconds,
    });
    if (error) return fail(res, status, error);
    // A photo sent again after its answer was lost.
    if (repeat) return res.json({ success: true, lastT: session.lastT, photoCount: session.sampleCount });
    if (session.sampleCount >= MAX_PHOTOS) return res.status(409).json(PHOTOS_FULL);

    try {
        const { stored, photoId } = await keepPhoto(session, sample, req.classPhoto, now);
        if (!stored) return refusePhoto(res, session._id);
        // The class was deleted while this was saving.
        if (!(await facultyClassModel.exists({ _id: session.class }))) {
            await deleteSessions({ _id: session._id });
            return fail(res, 404, NO_CLASS);
        }
        res.status(201).json({
            success: true,
            lastT: stored.lastT,
            photoCount: stored.sampleCount,
            photoSaved: Boolean(photoId),
            ...(!photoId && { message: FILES_OFF }),
        });
    } catch (err) {
        sendFileError(res, err, 'Saving a class session photo failed');
    }
}, 'Saving a class session photo failed');

// POST /api/classes/teaching/:id/sessions/:sessionId/photos/:photoId/link: one short-lived link, logged.
// Only the teacher gets here: admins can't open class session photos.
export const getSessionPhotoLink = onOwnSession((req, res, session) => {
    const actor = req.faculty._id;
    // A deleted photo's id is on no sample, so it reads as not kept.
    const photo = heldPhoto(session, req.params.photoId);
    // Due, but the hourly job hasn't deleted it yet.
    if (photo && session.photoExpiresAt <= new Date()) {
        res.set('Cache-Control', 'no-store');
        return fail(res, 410, PHOTO_EXPIRED);
    }
    return sendClassPhotoLink(res, {
        doc: { _id: session._id, photo, photoExpiresAt: session.photoExpiresAt },
        scope: 'classSession',
        refKey: 'session',
        actor,
        log: () => accessLogModel.create({
            actor, actorRole: 'faculty', action: 'sessionPhoto', class: session.class, session: session._id, subjects: [],
        }),
        noPhoto: PHOTO_GONE,
        failed: 'Making a class session photo link failed',
    });
}, 'Making a class session photo link failed');

// DELETE /api/classes/teaching/:id/sessions/:sessionId/photos/:photoId: the photo goes, its counts stay.
export const removeSessionPhoto = onOwnSession(async (req, res, session) => {
    const photoId = heldPhoto(session, req.params.photoId);
    if (!photoId) return fail(res, 404, PHOTO_GONE);
    await deleteSessionPhoto(session._id, photoId);
    const updated = await classSessionModel.findById(session._id).select(SUMMARY_PROJECTION).lean();
    if (!updated) return fail(res, 404, NO_SESSION);
    res.json({ success: true, session: reportView(updated) });
}, 'Deleting a class session photo failed');

// POST /api/classes/teaching/:id/sessions/:sessionId/finish { note? }: ends the session. Sent again, it
// answers the ended session. A session with no photos is deleted ({ deleted: true }).
export const finishSession = onOwnSession(async (req, res, session) => {
    const note = noteFrom(req.body?.note);
    if (note.error) return fail(res, 400, note.error);
    if (session.state === 'ended') return res.json({ success: true, session: sessionView(session) });
    const ended = await endSession(session, { endReason: 'stopped', endedAt: endOf(session.startedAt), note: note.value });
    if (ended.classGone) return fail(res, 404, NO_CLASS);
    if (ended.deleted) return res.json({ success: true, deleted: true });
    res.json({ success: true, session: sessionView(ended.session) });
}, 'Ending a class session failed');

// GET /api/classes/teaching/:id/sessions: the class's sessions, newest first, without their samples.
export const listSessions = async (req, res) => {
    try {
        const found = await ownClass(req, req.params.id);
        if (!found) return fail(res, 404, NO_CLASS);
        await endStale({ class: found._id });
        const sessions = await classSessionModel.find({ class: found._id })
            .select(SUMMARY_PROJECTION)
            .sort({ startedAt: -1 })
            .limit(LIST_LIMIT)
            .lean();
        res.json({ success: true, sessions: sessions.map(sessionView) });
    } catch (error) {
        serverError(res, 'Loading class sessions failed', error);
    }
};

// GET /api/classes/teaching/:id/sessions/:sessionId: with its samples, for the report.
export const getSession = onOwnSession(
    (req, res, session) => res.json({ success: true, session: reportView(session) }),
    'Loading a class session failed',
    { allSamples: true },
);

// PATCH /api/classes/teaching/:id/sessions/:sessionId { note }.
export const updateSession = onOwnSession(async (req, res, session) => {
    const note = noteFrom(req.body?.note);
    if (note.error) return fail(res, 400, note.error);
    if (note.value === undefined) return fail(res, 400, NOTHING_TO_CHANGE);
    const updated = await classSessionModel.findOneAndUpdate(
        { _id: session._id },
        { $set: { note: note.value } },
        { returnDocument: 'after' },
    ).select(SUMMARY_PROJECTION).lean();
    if (!updated) return fail(res, 404, NO_SESSION);
    res.json({ success: true, session: sessionView(updated) });
}, 'Changing a class session failed');

// DELETE /api/classes/teaching/:id/sessions/:sessionId, with its photos. The class's gap stays: the
// teacher already saw it.
export const removeSession = onOwnSession(async (req, res, session) => {
    await deleteSessions({ _id: session._id });
    res.json({ success: true });
}, 'Deleting a class session failed');
