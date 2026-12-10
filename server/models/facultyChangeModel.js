import mongoose from 'mongoose';

// The audit trail of faculty access given and removed by admins: who changed whom, when, and the new state.
// Kept apart from adminChange so each trail keeps one meaning. On account deletion (utils/userData.js) the
// rows about that person go, and where they were the admin making the change, `actor` is cleared.
const facultyChangeSchema = new mongoose.Schema({
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'user', default: null },
    target: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    isFaculty: { type: Boolean, required: true },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false });

facultyChangeSchema.index({ target: 1, createdAt: -1 });
facultyChangeSchema.index({ actor: 1 });

export default mongoose.models.facultyChange || mongoose.model('facultyChange', facultyChangeSchema);
