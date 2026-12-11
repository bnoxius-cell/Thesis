import mongoose from 'mongoose';

export const CLASS_NAME_MAX = 80;
export const CLASS_SECTION_MAX = 40;

// A class a faculty member teaches. Students join it themselves with its join code (utils/joinCodes.js);
// the teacher can't add anyone. Deleting one goes through utils/classCascade.js.
const facultyClassSchema = new mongoose.Schema({
    faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: CLASS_NAME_MAX },
    section: { type: String, default: '', trim: true, maxlength: CLASS_SECTION_MAX },
    joinCode: { type: String, required: true, unique: true },
    archivedAt: { type: Date, default: null },
    // When a class scan, and the last anonymous reading (a class mood or a class session), was saved; the
    // gap uses them. Never cleared, even when it's deleted: the two can't be taken close together
    // (utils/classMood.js).
    lastScanAt: { type: Date, default: null },
    lastMoodAt: { type: Date, default: null },
    // When the last class session ended. For display only.
    lastSessionAt: { type: Date, default: null },
}, { timestamps: true });

facultyClassSchema.index({ faculty: 1, createdAt: 1 });

export default mongoose.models.facultyClass || mongoose.model('facultyClass', facultyClassSchema);
