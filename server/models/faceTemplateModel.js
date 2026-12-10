import mongoose from 'mongoose';

// A student's enrolled face for class scans (plan 44): three descriptors from their own camera, each
// sealed with FACE_TEMPLATE_KEY (utils/faceTemplates.js). Never selected unless asked for, and only
// matching asks. consentVersion / adultConfirmedAt record what they agreed to and their 18+ answer.
const sealedSchema = new mongoose.Schema({
    iv: { type: Buffer, required: true },
    tag: { type: Buffer, required: true },
    data: { type: Buffer, required: true },
}, { _id: false });

const faceTemplateSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true, unique: true },
    descriptors: { type: [sealedSchema], select: false, required: true },
    consentAt: { type: Date, required: true },
    consentVersion: { type: String, required: true },
    adultConfirmedAt: { type: Date, required: true },
}, { timestamps: true });

export default mongoose.models.faceTemplate || mongoose.model('faceTemplate', faceTemplateSchema);
