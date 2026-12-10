import mongoose from 'mongoose';

// A student in a faculty class. Made only by the student joining with the class code; removed when they
// leave or the teacher removes them (utils/classCascade.js).
// scanOptInAt / scanOptInVersion: the student's own choice to be included in this class's face scans,
// and which consent text they agreed to (plan 44, batch C2). Null means not included.
const classMemberSchema = new mongoose.Schema({
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'facultyClass', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
    scanOptInAt: { type: Date, default: null },
    scanOptInVersion: { type: String, default: null },
}, { timestamps: true });

classMemberSchema.index({ class: 1, student: 1 }, { unique: true });
classMemberSchema.index({ student: 1 });

export default mongoose.models.classMember || mongoose.model('classMember', classMemberSchema);
