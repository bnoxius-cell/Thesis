import mongoose from 'mongoose';

// One workload reading per student per Manila day, sent by the app (the score is worked out in the
// browser, see client/src/utils/workload.js). `loadScore` is the same score with the PSS-10 and
// WHO-5 parts left out, so progress can set it next to the check-ins without counting them twice.
const workloadSnapshotSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    // The Manila calendar day, as YYYY-MM-DD.
    day: { type: String, required: true },
    score: { type: Number, required: true, min: 0, max: 100 },
    loadScore: { type: Number, required: true, min: 0, max: 100 },
}, { timestamps: true, versionKey: false });

workloadSnapshotSchema.index({ user: 1, day: 1 }, { unique: true });

export default mongoose.models.workloadSnapshot || mongoose.model('workloadSnapshot', workloadSnapshotSchema);
