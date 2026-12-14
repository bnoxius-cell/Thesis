import mongoose from 'mongoose';
import { PHOTO_INTERVALS, SESSION_NOTE_MAX, VIDEO_STATES } from '../utils/classSession.js';

export const SESSION_STATES = Object.freeze(['recording', 'ended']);
export const END_REASONS = Object.freeze(['stopped', 'stale', 'limit']);

const count = {
    type: Number, required: true, min: 0, validate: Number.isInteger,
};
const total = { type: Number, default: 0 };

// One recorded class session (plan 47): how many faces looked each way at each reading, and their totals.
// It names no student and holds no per-face data: counts, plus up to MAX_PHOTOS plain photos kept
// PHOTO_DAYS (plan 51, utils/classScan.js). The video stays on the teacher's device and never reaches the
// server; `video` only says where it is. Deleting goes through utils/classCascade.js.
const classSessionSchema = new mongoose.Schema({
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'facultyClass', required: true },
    faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    note: { type: String, default: '', trim: true, maxlength: SESSION_NOTE_MAX },
    // The "my class knows" wording the teacher confirmed before recording, when (server time), and what
    // read the faces.
    noticeVersion: { type: String, required: true },
    noticeConfirmedAt: { type: Date, required: true },
    engineVersion: { type: String, required: true },
    state: { type: String, enum: SESSION_STATES, default: 'recording' },
    endReason: { type: String, enum: [...END_REASONS, null], default: null },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date, default: null },
    // Seconds between photos. null: a session recorded as video, before photos.
    intervalSeconds: { type: Number, enum: [...PHOTO_INTERVALS, null], default: null },
    // When every photo still kept is deleted.
    photoExpiresAt: { type: Date, default: null },
    // The server's time at the last batch, and the last sample's `t` (seconds of recorded time).
    lastSampleAt: { type: Date, default: null },
    lastT: { type: Number, default: null },
    sampleCount: { type: Number, default: 0 },
    samples: [{
        _id: false, t: count, relaxed: count, neutral: count, tense: count, unsure: count, smiling: count,
        photo: { type: mongoose.Schema.Types.ObjectId, ref: 'file', default: null },
        photoDeletedAt: { type: Date, default: null },
    }],
    // Summed by the server from the samples it accepted.
    totals: {
        relaxed: total, neutral: total, tense: total, unsure: total, smiling: total,
    },
    video: {
        state: { type: String, enum: VIDEO_STATES, required: true },
        device: { type: String, required: true },
    },
}, { timestamps: true });

classSessionSchema.index({ class: 1, startedAt: -1 });
classSessionSchema.index({ faculty: 1, state: 1 });
classSessionSchema.index({ state: 1, lastSampleAt: 1 });
classSessionSchema.index({ photoExpiresAt: 1 });
// One live session per teacher, even when two starts arrive at once.
classSessionSchema.index({ faculty: 1 }, { unique: true, partialFilterExpression: { state: 'recording' } });

export default mongoose.models.classSession || mongoose.model('classSession', classSessionSchema);
