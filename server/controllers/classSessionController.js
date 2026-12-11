import facultyClassModel from '../models/facultyClassModel.js';
import classSessionModel from '../models/classSessionModel.js';
import {
    DEVICE_PATTERN, MAX_SAMPLES, SESSION_NOTE_MAX, SESSION_NOTICE_VERSION, endOf, samplesFrom, totalsOf,
} from '../utils/classSession.js';
import { ENGINE_VERSION_PATTERN, sessionGapRefusal } from '../utils/classMood.js';
import { endSession, endStale } from '../utils/classSessionEnd.js';
import { hit } from '../utils/rateLimit.js';
import { isId, refusal, serverError } from '../utils/httpErrors.js';
import { NO_CLASS, claimMode, fail, ownClass, textFrom } from './classController.js';

// Class sessions (plan 47). Teacher routes run behind requireFaculty and find sessions only through the
// teacher's own class. The server gets the face counts of each reading, the note and a coarse device
// label; never the video, a face, a per-face reading or a student. It can't check that the class was told
// or that the counts came from a camera, so a session is the teacher's own note, seen by nobody else.

const NO_SESSION = 'Class session not found.';
const RELOAD = 'Reload the page and try again.';
const NOTHING_TO_CHANGE = 'Nothing to change.';
const TOO_MANY = 'Too many tries. Wait a minute and try again.';
const LIST_LIMIT = 200;
const IDS_LIMIT = 2000;
const DUPLICATE_KEY = 11000;
const START_RATE = { limit: 5, windowMs: 60 * 1000 };
// A batch a minute while recording, with room for retries.
const SAMPLES_RATE = { limit: 20, windowMs: 60 * 1000 };
// What the teacher may say happened to the video on her device.
const VIDEO_CHANGES = Object.freeze(['deleted', 'missing']);

const ALREADY_RECORDING = {
    success: false, code: 'already_recording', message: "You're already recording a class session. Stop it first.",
};
const SESSION_ENDED = { success: false, code: 'session_ended', message: 'This class session has already ended.' };
const RETRY = { success: false, code: 'retry', message: 'Send the readings again.' };

const noteFrom = (value) => textFrom(value, { label: 'note', max: SESSION_NOTE_MAX, required: false, allowEmpty: true });

// The start a teacher sent: { fields } or a refusal.
const startFieldsFrom = (body) => {
    if (body?.noticeConfirmed !== true) return refusal('Confirm that your class knows first.');
    if (body.noticeVersion !== SESSION_NOTICE_VERSION) {
        return refusal('Reload the page to see the latest wording, then confirm again.');
    }
    const note = noteFrom(body.note);
    if (note.error) return refusal(note.error);
    const { noticeVersion, engineVersion, device, withVideo } = body;
    if (typeof engineVersion !== 'string' || !ENGINE_VERSION_PATTERN.test(engineVersion)) return refusal(RELOAD);
    if (typeof device !== 'string' || !DEVICE_PATTERN.test(device)) return refusal(RELOAD);
    if (typeof withVideo !== 'boolean') return refusal(RELOAD);
    return {
        fields: {
            note: note.value ?? '', noticeVersion, engineVersion, video: { state: withVideo ? 'onDevice' : 'none', device },
        },
    };
};

// Without the samples; getSession adds them.
const sessionView = (session) => ({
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
    video: { state: session.video.state, device: session.video.device },
});

// The teacher's own session in their own class, or null (also for a malformed id).
const ownSession = async (req, { samples }) => {
    const found = await ownClass(req, req.params.id);
    if (!found || !isId(req.params.sessionId)) return null;
    const query = classSessionModel.findOne({ _id: req.params.sessionId, class: found._id });
    return (samples ? query : query.select('-samples')).lean();
};

// A route on one of the teacher's own sessions: `handler(req, res, session)` runs only when the class is
// theirs and the session is in it; anything else answers 404. The samples are loaded only when asked for.
const onOwnSession = (handler, label, { samples = false } = {}) => async (req, res) => {
    try {
        const session = await ownSession(req, { samples });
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

// POST /api/classes/teaching/:id/sessions { noticeConfirmed, noticeVersion, engineVersion, device, withVideo,
// note? }: records the teacher's "my class knows" confirm with the server's time and claims the class's gap.
// The device opens the camera only after this answers 201.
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
        if (await classSessionModel.exists({ faculty: teacherId, state: 'recording' })) {
            return res.status(409).json(ALREADY_RECORDING);
        }
        const gap = sessionGapRefusal(found.lastScanAt);
        if (gap) return res.status(409).json(gap);
        if (!(await claimMode(found._id, teacherId, { field: 'lastMoodAt', other: 'lastScanAt' }, now))) {
            const current = await ownClass(req, req.params.id);
            if (!current) return fail(res, 404, NO_CLASS);
            return res.status(409).json(sessionGapRefusal(current.lastScanAt));
        }
        const { session, conflict } = await createSession({
            class: found._id, faculty: teacherId, ...fields, noticeConfirmedAt: now, startedAt: now,
        });
        if (conflict) return res.status(409).json(conflict);
        // The class was deleted while this was starting.
        if (!(await facultyClassModel.exists({ _id: found._id }))) {
            await classSessionModel.deleteOne({ _id: session._id });
            return fail(res, 404, NO_CLASS);
        }
        res.status(201).json({ success: true, session: sessionView(session.toObject()) });
    } catch (err) {
        serverError(res, 'Starting a class session failed', err);
    }
};

// A batch that matched no recording session when it was stored: the session ended or filled up meanwhile,
// or another batch got in first.
const refuseBatch = async (res, sessionId, count, now) => {
    const current = await classSessionModel.findById(sessionId).select('-samples').lean();
    if (!current) return fail(res, 404, NO_SESSION);
    if (current.state === 'ended') return res.status(409).json(SESSION_ENDED);
    if (current.sampleCount + count > MAX_SAMPLES) {
        await endSession(current, { endReason: 'limit', endedAt: endOf(current.startedAt, now) });
        return res.status(409).json(SESSION_ENDED);
    }
    return res.status(409).json(RETRY);
};

const storeSamples = onOwnSession(async (req, res, session) => {
    if (session.state === 'ended') return res.status(409).json(SESSION_ENDED);
    const now = new Date();
    const { samples, error, status } = samplesFrom(req.body?.samples, {
        lastT: session.lastT, elapsedSeconds: (now - session.startedAt) / 1000,
    });
    if (error) return fail(res, status, error);
    // A batch sent again after its answer was lost.
    if (!samples.length) return res.json({ success: true, lastT: session.lastT });
    const addTotals = Object.entries(totalsOf(samples)).map(([band, sum]) => [`totals.${band}`, sum]);
    const stored = await classSessionModel.findOneAndUpdate(
        { _id: session._id, state: 'recording', lastT: session.lastT, sampleCount: { $lte: MAX_SAMPLES - samples.length } },
        {
            $push: { samples: { $each: samples } },
            $inc: { sampleCount: samples.length, ...Object.fromEntries(addTotals) },
            $set: { lastT: samples.at(-1).t, lastSampleAt: now },
        },
        { returnDocument: 'after' },
    ).select('lastT').lean();
    if (!stored) return refuseBatch(res, session._id, samples.length, now);
    res.json({ success: true, lastT: stored.lastT });
}, 'Saving class session readings failed');

// POST /api/classes/teaching/:id/sessions/:sessionId/samples { samples }: answers the last stored `t`, so
// the device can drop what it has sent.
export const addSamples = (req, res) => (hit(`class-session-samples:${req.faculty._id}`, SAMPLES_RATE).ok
    ? storeSamples(req, res)
    : fail(res, 429, TOO_MANY));

// POST /api/classes/teaching/:id/sessions/:sessionId/finish { note? }: ends the session. Sent again, it
// answers the ended session. A session with no readings is deleted ({ deleted: true }).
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
            .select('-samples')
            .sort({ startedAt: -1 })
            .limit(LIST_LIMIT)
            .lean();
        res.json({ success: true, sessions: sessions.map((session) => sessionView(session)) });
    } catch (error) {
        serverError(res, 'Loading class sessions failed', error);
    }
};

// GET /api/classes/teaching/:id/sessions/:sessionId: with its samples, for the report.
export const getSession = onOwnSession(
    (req, res, session) => res.json({ success: true, session: { ...sessionView(session), samples: session.samples } }),
    'Loading a class session failed',
    { samples: true },
);

// PATCH /api/classes/teaching/:id/sessions/:sessionId { note?, videoState? }: videoState says the video on
// the recording device was deleted or is missing; only a video still thought to be there can change.
export const updateSession = onOwnSession(async (req, res, session) => {
    const note = noteFrom(req.body?.note);
    if (note.error) return fail(res, 400, note.error);
    const changes = {};
    if (note.value !== undefined) changes.note = note.value;
    const videoState = req.body?.videoState;
    if (videoState !== undefined) {
        if (!VIDEO_CHANGES.includes(videoState) || session.video.state !== 'onDevice') {
            return fail(res, 400, NOTHING_TO_CHANGE);
        }
        changes['video.state'] = videoState;
    }
    if (!Object.keys(changes).length) return fail(res, 400, NOTHING_TO_CHANGE);
    const updated = await classSessionModel.findOneAndUpdate(
        { _id: session._id, ...(videoState !== undefined && { 'video.state': 'onDevice' }) },
        { $set: changes },
        { returnDocument: 'after' },
    ).select('-samples').lean();
    if (!updated) return fail(res, 400, NOTHING_TO_CHANGE);
    res.json({ success: true, session: sessionView(updated) });
}, 'Changing a class session failed');

// DELETE /api/classes/teaching/:id/sessions/:sessionId. The class's gap stays: the teacher already saw it.
// The video on the device goes through the client (its sweep catches other devices).
export const removeSession = onOwnSession(async (req, res, session) => {
    await classSessionModel.deleteOne({ _id: session._id });
    res.json({ success: true });
}, 'Deleting a class session failed');

// GET /api/classes/teaching/session-ids: every session of this teacher's, in any class, so the device can
// delete videos whose report is gone.
export const listSessionIds = async (req, res) => {
    try {
        const rows = await classSessionModel.find({ faculty: req.faculty._id })
            .select('_id')
            .sort({ startedAt: -1 })
            .limit(IDS_LIMIT)
            .lean();
        res.json({ success: true, ids: rows.map(({ _id }) => String(_id)) });
    } catch (error) {
        serverError(res, 'Loading class session ids failed', error);
    }
};
