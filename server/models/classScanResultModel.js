import mongoose from 'mongoose';
import { RESULT_RANGES, SCAN_BANDS, UNSURE_REASONS } from '../utils/classScan.js';

// One matched student's reading in a class scan: the numbers the teacher's device read from their face and
// the band the server worked out from them (utils/classScan.js bandFor). Only students who opted in to the
// class's scans ever get a row; withdrawing deletes it (utils/classCascade.js).
const { tension, faceWidth, detectScore, yaw, luma, topExpressionProbability } = RESULT_RANGES;

const classScanResultSchema = new mongoose.Schema({
    scan: { type: mongoose.Schema.Types.ObjectId, ref: 'classScan', required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'facultyClass', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    // Null when the band is unsure.
    tension: { type: Number, default: null, min: tension.min, max: tension.max },
    band: { type: String, enum: SCAN_BANDS, required: true },
    unsureReason: { type: String, enum: [...UNSURE_REASONS, null], default: null },
    faceWidth: { type: Number, required: true, min: faceWidth.min, max: faceWidth.max },
    detectScore: { type: Number, required: true, min: detectScore.min, max: detectScore.max },
    yaw: { type: Number, required: true, min: yaw.min, max: yaw.max },
    luma: { type: Number, required: true, min: luma.min, max: luma.max },
    topExpressionProbability: {
        type: Number, required: true, min: topExpressionProbability.min, max: topExpressionProbability.max,
    },
}, { timestamps: true });

classScanResultSchema.index({ class: 1, student: 1, createdAt: -1 });
classScanResultSchema.index({ scan: 1 });
classScanResultSchema.index({ student: 1 });

export default mongoose.models.classScanResult || mongoose.model('classScanResult', classScanResultSchema);
