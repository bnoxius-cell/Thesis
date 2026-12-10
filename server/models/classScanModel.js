import mongoose from 'mongoose';

export const SCAN_MOMENTS = Object.freeze(['before', 'after', 'other']);
export const SCAN_NOTE_MAX = 80;

// One saved class scan (plan 44, section 2.3): when it was taken, and the review photo (everything
// pixelated except the matched students) until it is deleted at day 30 or when someone in it withdraws.
// The per-student readings are classScanResult rows. Deleting goes through utils/classCascade.js.
const classScanSchema = new mongoose.Schema({
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'facultyClass', required: true },
    faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    moment: { type: String, enum: SCAN_MOMENTS, required: true },
    note: { type: String, default: '', trim: true, maxlength: SCAN_NOTE_MAX },
    facesMatched: { type: Number, required: true, min: 0 },
    // The stored file row; null when files were off, or once the photo is deleted.
    photo: { type: mongoose.Schema.Types.ObjectId, ref: 'file', default: null },
    photoExpiresAt: { type: Date, default: null },
    photoDeletedAt: { type: Date, default: null },
}, { timestamps: true });

classScanSchema.index({ class: 1, createdAt: -1 });
classScanSchema.index({ faculty: 1 });
classScanSchema.index({ photoExpiresAt: 1 });

export default mongoose.models.classScan || mongoose.model('classScan', classScanSchema);
