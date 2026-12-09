import mongoose from 'mongoose';

// The audit trail of admin access given and removed in the app: who changed whom, when, and the new state.
// On account deletion (utils/userData.js) the rows about that person go, and where they were the one making
// the change, `actor` is cleared so the record stays without naming them.
const adminChangeSchema = new mongoose.Schema({
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'user', default: null },
    target: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    isAdmin: { type: Boolean, required: true },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false });

adminChangeSchema.index({ target: 1, createdAt: -1 });
adminChangeSchema.index({ actor: 1 });

export default mongoose.models.adminChange || mongoose.model('adminChange', adminChangeSchema);
