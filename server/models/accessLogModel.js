import mongoose from 'mongoose';

const KEEP_DAYS = 365;

// Every time a teacher or an admin opens a class scan report or its photo (plan 44, section 2.5). Written
// by the server, never by a request. `subjects` are the students the report or photo shows; they're pulled
// out when a student withdraws or deletes their account, and `actor` is cleared when the reader's account
// goes. Rows outlive the scan they name.
const accessLogSchema = new mongoose.Schema({
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'user', default: null },
    actorRole: { type: String, enum: ['faculty', 'admin'], required: true },
    action: { type: String, enum: ['scan', 'photo'], required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'facultyClass', required: true },
    scan: { type: mongoose.Schema.Types.ObjectId, ref: 'classScan', required: true },
    subjects: [{ type: mongoose.Schema.Types.ObjectId, ref: 'user' }],
    at: { type: Date, default: Date.now },
});

accessLogSchema.index({ at: 1 }, { expireAfterSeconds: KEEP_DAYS * 24 * 60 * 60 });
accessLogSchema.index({ subjects: 1 });
accessLogSchema.index({ actor: 1 });

export default mongoose.models.accessLog || mongoose.model('accessLog', accessLogSchema);
