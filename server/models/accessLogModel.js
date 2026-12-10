import mongoose from 'mongoose';

const KEEP_DAYS = 365;

export const SCAN_ACTIONS = Object.freeze(['scan', 'photo']);
const isScanRead = function isScanRead() { return SCAN_ACTIONS.includes(this.action); };

// Every time a teacher or an admin opens a class scan report or its photo, or a teacher opens a face check
// report a student sent them (plan 44, section 2.5). Written by the server, never by a request. A scan read
// names its class and scan, a sent report read names the report. `subjects` are the students it shows;
// they're pulled out when a student withdraws from scans or deletes their account, and `actor` is cleared
// when the reader's account goes. Rows outlive the scan or report they name.
const accessLogSchema = new mongoose.Schema({
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'user', default: null },
    actorRole: { type: String, enum: ['faculty', 'admin'], required: true },
    action: { type: String, enum: [...SCAN_ACTIONS, 'sharedReport'], required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'facultyClass', default: null, required: isScanRead },
    scan: { type: mongoose.Schema.Types.ObjectId, ref: 'classScan', default: null, required: isScanRead },
    report: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'sharedReport',
        default: null,
        required: function isReportRead() { return this.action === 'sharedReport'; },
    },
    subjects: [{ type: mongoose.Schema.Types.ObjectId, ref: 'user' }],
    at: { type: Date, default: Date.now },
});

accessLogSchema.index({ at: 1 }, { expireAfterSeconds: KEEP_DAYS * 24 * 60 * 60 });
accessLogSchema.index({ subjects: 1 });
accessLogSchema.index({ actor: 1 });

export default mongoose.models.accessLog || mongoose.model('accessLog', accessLogSchema);
