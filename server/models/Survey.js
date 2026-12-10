import mongoose from 'mongoose';
import { CHECKIN_CONTEXTS } from '../utils/checkinContext.js';

const pssResponseSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    score: { type: Number, required: true, min: 0, max: 40 },
    responses: { type: [Number], required: true }, // array of 10 answers (0-4 each)
    context: { type: String, enum: CHECKIN_CONTEXTS, default: null },
    // When the student ticked the honesty notes before this check-in, and which wording
    // (utils/honesty.js). Null on rows saved before the gate existed.
    acknowledgedAt: { type: Date, default: null },
    ackVersion: { type: String, default: null },
    createdAt: { type: Date, default: Date.now },
});

const whoResponseSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    score: { type: Number, required: true, min: 0, max: 100 },
    responses: { type: [Number], required: true }, // array of 5 answers (0-5 each)
    context: { type: String, enum: CHECKIN_CONTEXTS, default: null },
    acknowledgedAt: { type: Date, default: null },
    ackVersion: { type: String, default: null },
    createdAt: { type: Date, default: Date.now },
});

export const WHOResponse = mongoose.models.WHOResponse || mongoose.model('WHOResponse', whoResponseSchema);
export const PSSResponse = mongoose.models.PSSResponse || mongoose.model('PSSResponse', pssResponseSchema);