import mongoose from 'mongoose';

export const MATCH_TOKEN_MINUTES = 10;

// The answer to one class scan match (plan 44, section 2.3): which face in the teacher's photo is which
// student. The scan upload (batch C3) must bring the token back within 10 minutes, once, so only faces the
// server matched can be stored clear. No descriptors: faces that matched nobody leave no trace.
const scanMatchSchema = new mongoose.Schema({
    token: { type: String, required: true, unique: true },
    faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'facultyClass', required: true },
    faceCount: { type: Number, required: true },
    matches: [{
        _id: false,
        face: { type: Number, required: true },
        student: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    }],
    usedAt: { type: Date, default: null },
    // Set when a student it named withdrew (and was taken out of `matches`), so the upload can say why.
    choiceChanged: Boolean,
    expiresAt: { type: Date, required: true },
});

scanMatchSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
scanMatchSchema.index({ class: 1 });
scanMatchSchema.index({ 'matches.student': 1 });

export default mongoose.models.scanMatch || mongoose.model('scanMatch', scanMatchSchema);
