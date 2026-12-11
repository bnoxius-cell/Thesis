import mongoose from 'mongoose';

export const MOOD_MOMENTS = Object.freeze(['before', 'during', 'after', 'other']);
export const MOOD_NOTE_MAX = 80;

const faceCount = {
    type: Number, required: true, min: 0, validate: Number.isInteger,
};

// One anonymous class mood reading (plan 45): how many faces in a class photo looked each way, and the
// plain photo for PHOTO_DAYS (plan 46). It names no student, holds no per-face data and is never linked to
// class scans. Deleting goes through utils/classCascade.js.
const classMoodSchema = new mongoose.Schema({
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'facultyClass', required: true },
    faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    moment: { type: String, enum: MOOD_MOMENTS, required: true },
    note: { type: String, default: '', trim: true, maxlength: MOOD_NOTE_MAX },
    counts: {
        relaxed: faceCount,
        neutral: faceCount,
        tense: faceCount,
        unsure: faceCount,
    },
    // The "I told the class" wording the teacher confirmed before this photo, and what read the faces.
    noticeVersion: { type: String, required: true },
    engineVersion: { type: String, required: true },
    // The stored file row; null when files were off, or once the photo is deleted.
    photo: { type: mongoose.Schema.Types.ObjectId, ref: 'file', default: null },
    photoExpiresAt: { type: Date, default: null },
    photoDeletedAt: { type: Date, default: null },
}, { timestamps: true });

classMoodSchema.index({ class: 1, createdAt: -1 });
classMoodSchema.index({ faculty: 1 });
classMoodSchema.index({ photoExpiresAt: 1 });

export default mongoose.models.classMood || mongoose.model('classMood', classMoodSchema);
