import mongoose from 'mongoose';

// How many people used the app on a Manila day or in a Manila week (Monday start), and how many
// sign-ins a day had. Counters only: no user ids, so nobody's own history is kept here
// (utils/activity.js keeps them).
const activityStatSchema = new mongoose.Schema({
    period: { type: String, enum: ['day', 'week'], required: true },
    // The day, or the Monday that starts the week, as YYYY-MM-DD.
    key: { type: String, required: true },
    activeUsers: { type: Number, default: 0 },
    signIns: { type: Number, default: 0 },
}, { versionKey: false });

activityStatSchema.index({ period: 1, key: 1 }, { unique: true });

export default mongoose.models.activityStat || mongoose.model('activityStat', activityStatSchema);
