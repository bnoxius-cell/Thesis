import mongoose from 'mongoose';
import { FACE_MODEL_VERSIONS, READING_RANGES, CHECKIN_KINDS } from '../utils/faceCheck.js';

// One face check, worked out on the student's device. Only these numbers are kept: never a
// picture, landmarks or per-frame scores. Readings relate to health, so they are sensitive
// personal information (RA 10173): saved only with consent, deleted when consent is withdrawn.
const { tension, blinkPerMin, quality } = READING_RANGES;

const checkInLinkSchema = new mongoose.Schema({
    kind: { type: String, enum: CHECKIN_KINDS, required: true },
    id: { type: mongoose.Schema.Types.ObjectId, required: true },
}, { _id: false, id: false });

const faceReadingSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    tension: { type: Number, required: true, min: tension.min, max: tension.max },
    blinkPerMin: { type: Number, required: true, min: blinkPerMin.min, max: blinkPerMin.max },
    quality: { type: Number, required: true, min: quality.min, max: quality.max },
    modelVersion: { type: String, enum: FACE_MODEL_VERSIONS, required: true },
    // The check-in this reading was taken right after, when the student started it from the result.
    checkIn: { type: checkInLinkSchema, default: null },
}, { timestamps: true, versionKey: false });

faceReadingSchema.index({ user: 1, createdAt: -1 });

export default mongoose.models.faceReading || mongoose.model('faceReading', faceReadingSchema);
