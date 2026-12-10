import mongoose from 'mongoose';
import { COMPARISONS, TRENDS } from '../utils/faceReport.js';

// A face check report a student chose to send to one of their teachers (plan 44, section 2.4): a frozen
// snapshot of numbers (utils/faceReport.js), never a picture. Health-related, so only the student and that
// teacher can open it, every teacher open is logged, and it goes when the student takes it back, after
// `expiresAt` (TTL), or when they no longer share a class (utils/sharedReports.js).
const { ObjectId } = mongoose.Schema.Types;

const readingSchema = new mongoose.Schema({
    at: { type: Date, required: true },
    tension: { type: Number, required: true },
    comparison: { type: String, enum: COMPARISONS, required: true },
}, { _id: false });

const checkInSchema = new mongoose.Schema({
    score: { type: Number, required: true },
    at: { type: Date, required: true },
}, { _id: false });

const snapshotSchema = new mongoose.Schema({
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    readings: { type: [readingSchema], default: [] },
    count: { type: Number, required: true },
    latest: { type: new mongoose.Schema({ at: Date, tension: Number }, { _id: false }), default: null },
    median: { type: Number, default: null },
    blinkAverage: { type: Number, default: null },
    trend: { type: String, enum: TRENDS, required: true },
    // Only when the student ticked "Also include my latest PSS-10 and WHO-5 results".
    checkIns: {
        type: new mongoose.Schema({
            pss: { type: checkInSchema, default: null },
            who: { type: checkInSchema, default: null },
        }, { _id: false }),
        default: null,
    },
}, { _id: false });

const sharedReportSchema = new mongoose.Schema({
    student: { type: ObjectId, ref: 'user', required: true },
    faculty: { type: ObjectId, ref: 'user', required: true },
    snapshot: { type: snapshotSchema, required: true },
    sentAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    // The teacher's first open.
    viewedAt: { type: Date, default: null },
}, { versionKey: false });

sharedReportSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sharedReportSchema.index({ student: 1, sentAt: -1 });
sharedReportSchema.index({ faculty: 1, sentAt: -1 });

export default mongoose.models.sharedReport || mongoose.model('sharedReport', sharedReportSchema);
