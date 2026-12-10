import mongoose from 'mongoose';
import { CHECKIN_CONTEXTS } from '../utils/checkinContext.js';

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, default: '' },
    // True once the user has chosen a password themselves (sign-up or an emailed-code reset).
    // Google sign-ups store a random hash they never see, so this stays false for them.
    passwordSet: { type: Boolean, default: false },
    bio: { type: String, default: '' },
    program: { type: String, default: 'BS Information Technology' },
    studyHoursPerDay: { type: Number, default: 4 },
    sleepHours: { type: Number, default: 7 },
    hasRegularSleepSchedule: { type: Boolean, default: true },
    usualSleepStart: { type: String, default: '23:00' },
    usualWakeTime: { type: String, default: '07:00' },
    travelMinutesPerDay: { type: Number, default: 0, min: 0, max: 240 },
    wellbeingGoal: { type: String, enum: ['steady', 'catch-up', 'high-performance'], default: 'steady' },
    friends: [{ type: mongoose.Schema.Types.ObjectId, ref: 'user' }],
    authProvider: { type: String, enum: ['local', 'google'], default: 'local' },
    googleId: { type: String, sparse: true },
    avatar: { type: String, default: '' },
    verifyEmailOtp: { type: String, default: '' },
    verifyEmailOtpExpireAt: { type: Number, default: 0 },
    // Wrong guesses at the current code; too many burns it (see consumeOtp in authController).
    verifyEmailOtpAttempts: { type: Number, default: 0 },
    isAccountVerified: { type: Boolean, default: false },
    // Every session cookie carries the version it was issued at (utils/session.js); raising this ends all
    // older sessions. Accounts saved before the field existed read as 0, like the tokens issued then.
    sessionVersion: { type: Number, default: 0 },
    // Admin access given in the app by another admin (utils/adminRoles.js). ADMIN_EMAILS admins don't
    // need it; utils/adminAccess.js is the one place that decides who is an admin.
    isAdmin: { type: Boolean, default: false },
    // Faculty access, given and removed only by admins (utils/facultyRoles.js); utils/facultyAccess.js
    // decides who is faculty. The agreement date and version say which Faculty agreement they accepted;
    // faculty routes refuse until it is the current one.
    isFaculty: { type: Boolean, default: false },
    facultyAgreementAt: { type: Date, default: null },
    facultyAgreementVersion: { type: String, default: null },
    resetPasswordOtp: { type: String, default: '' },
    resetPasswordOtpExpireAt: { type: Number, default: 0 },
    resetPasswordOtpAttempts: { type: Number, default: 0 },
    lastPSSSubmission: { type: Date, default: null },
    latestPSSScore: { type: Number, default: null },
    lastWHOSubmission: { type: Date, default: null },
    latestWHOScore: { type: Number, default: null },
    checkInContext: { type: String, enum: CHECKIN_CONTEXTS, default: null },
    checkInContextAt: { type: Date, default: null },
    profileTag: { type: String, unique: true, sparse: true, default: null },
    // Which version of the Terms and Privacy Policy this user agreed to, and when.
    termsVersion: { type: String, default: '' },
    termsAcceptedAt: { type: Date, default: null },
    // When this user agreed to answer check-ins honestly, and which pledge text (utils/honesty.js).
    // Null for accounts made before the pledge existed.
    pledgeAcceptedAt: { type: Date, default: null },
    pledgeVersion: { type: String, default: null },
    // The optional face check: when this user turned it on and which consent text they agreed to.
    // Null means off; turning it off deletes every reading (faceController).
    faceConsentAt: { type: Date, default: null },
    faceConsentVersion: { type: String, default: null },
    // The newest "What's new" entry id this user has seen (ids are release dates, see releaseNotes.js).
    seenNotesVersion: { type: String, default: '' },
    // The in-app guide (welcome tour and Get started card). A date means it happened, null means not yet.
    // welcomeDoneAt: finished or skipped the tour. setupHiddenAt: hid the Get started card.
    // setupDoneAt: completed every Get started step (set once, by the server).
    guide: {
        welcomeDoneAt: { type: Date, default: null },
        setupHiddenAt: { type: Date, default: null },
        setupDoneAt: { type: Date, default: null },
    },
    // The last Manila day and week (its Monday) this user opened the app, as YYYY-MM-DD. Only the
    // latest one, no history: utils/activity.js uses them to count each person once a day and week.
    lastActiveDay: { type: String, default: null },
    lastActiveWeek: { type: String, default: null },
    // Bytes this student's files hold in storage (fileBudget reserves and releases it atomically).
    storageUsedBytes: { type: Number, default: 0, min: 0 },
    // What this user wants to hear about. Everything is on by default. groupOverrides
    // tune it per group: 'all' follows the toggles, 'tasks' only lets shared tasks
    // through, 'muted' silences the group completely.
    notificationPrefs: {
        taskReminders: { type: Boolean, default: true },
        reminderLeadHours: { type: Number, enum: [3, 24, 48], default: 24 },
        friendActivity: { type: Boolean, default: true },
        scheduleShares: { type: Boolean, default: true },
        groupMessages: { type: Boolean, default: true },
        groupTasks: { type: Boolean, default: true },
        groupMembers: { type: Boolean, default: true },
        groupOverrides: {
            type: [{
                _id: false,
                group: { type: mongoose.Schema.Types.ObjectId, ref: 'group', required: true },
                level: { type: String, enum: ['all', 'tasks', 'muted'], default: 'all' },
            }],
            default: [],
        },
    },
}, { timestamps: true });

function generateProfileTag() {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
}

// CORRECTED pre‑save hook – no `next` parameter, just an async function
userSchema.pre('save', async function() {
    if (!this.profileTag) {
        let isUnique = false;
        let newTag;
        while (!isUnique) {
            newTag = generateProfileTag();
            const existing = await mongoose.models.user?.findOne({ profileTag: newTag });
            if (!existing) isUnique = true;
        }
        this.profileTag = newTag;
    }
});

const userModel = mongoose.models.user || mongoose.model('user', userSchema);
export default userModel;
