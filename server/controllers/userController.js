import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import userModel from '../models/userModel.js';
import Friend from '../models/Friend.js';
import groupModel from '../models/groupMode.js';
import reviewerModel from '../models/reviewerModel.js';
import flashcardModel from '../models/flashcardModel.js';
import faceTemplateModel from '../models/faceTemplateModel.js';
import { LEGAL_VERSION } from '../utils/legal.js';
import { pledgeAccepted } from '../utils/honesty.js';
import { isValidPicture } from '../utils/images.js';
import { serverError } from '../utils/httpErrors.js';
import { setupSteps } from '../utils/setupSteps.js';
import { isAdminUser } from '../utils/adminAccess.js';
import { isFacultyUser, facultyAgreementNeeded } from '../utils/facultyAccess.js';
import { CLASS_SCAN_CONSENT_VERSION } from '../utils/classScan.js';
import { markActive } from '../utils/activity.js';
import { hit } from '../utils/rateLimit.js';
import { withUserLock } from '../utils/userLock.js';
import { verifyGoogleIdToken } from '../utils/googleAuth.js';
import { deleteAccount as deleteAccountData } from '../utils/accountDeletion.js';
import { withoutLosingLastAdmin } from '../utils/adminRoles.js';
import { clearSessionCookie } from '../utils/session.js';

const MAX_BIO_LENGTH = 200;
const MAX_NAME_LENGTH = 60;
const MAX_PROGRAM_LENGTH = 80;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const WELLBEING_GOALS = ['steady', 'catch-up', 'high-performance'];

// The guide dates as booleans: clients only need to know whether each thing happened.
const guideFlags = (user) => ({
    welcomeDone: Boolean(user.guide?.welcomeDoneAt),
    setupHidden: Boolean(user.guide?.setupHiddenAt),
    setupDone: Boolean(user.guide?.setupDoneAt),
});

export const getUserData = async (req, res) => {
    try {
        const userId = req.userId;
        const user = await userModel.findById(userId);

        if (!user) {
            return res.json({ success: false, message: 'User not found.' });
        }

        // The app loads this on every start, so this is where a visit counts. Like sign-ins, only
        // verified accounts count, and admins are left out of the numbers.
        const isAdmin = isAdminUser(user);
        if (user.isAccountVerified && !isAdmin) await markActive(user._id);
        const classScanEnrolled = Boolean(await faceTemplateModel.exists({
            user: user._id, consentVersion: CLASS_SCAN_CONSENT_VERSION,
        }));

        res.json({
            success: true,
            userData: {
                _id: user._id,
                name: user.name,
                email: user.email,
                createdAt: user.createdAt,
                isAccountVerified: user.isAccountVerified,
                authProvider: user.authProvider,
                avatar: user.avatar,
                bio: user.bio,
                program: user.program,
                studyHoursPerDay: user.studyHoursPerDay,
                sleepHours: user.sleepHours,
                hasRegularSleepSchedule: user.hasRegularSleepSchedule,
                usualSleepStart: user.usualSleepStart,
                usualWakeTime: user.usualWakeTime,
                travelMinutesPerDay: user.travelMinutesPerDay,
                wellbeingGoal: user.wellbeingGoal,
                lastPSSSubmission: user.lastPSSSubmission,
                latestPSSScore: user.lastPSSSubmission ? user.latestPSSScore : null,
                lastWHOSubmission: user.lastWHOSubmission,
                latestWHOScore: user.lastWHOSubmission ? user.latestWHOScore : null,
                checkInContext: user.checkInContext,
                checkInContextAt: user.checkInContextAt,
                // ✅ Added profileTag
                profileTag: user.profileTag,
                termsVersion: user.termsVersion,
                currentLegalVersion: LEGAL_VERSION,
                seenNotesVersion: user.seenNotesVersion,
                guide: guideFlags(user),
                termsAcceptedAt: user.termsAcceptedAt,
                pledgeAcceptedAt: user.pledgeAcceptedAt,
                faceConsentAt: user.faceConsentAt,
                faceConsentVersion: user.faceConsentVersion,
                // Only whether the user chose a password of their own: the hash never leaves the server.
                // Google sign-ups store a random hash, so they count as having none until they set one.
                hasPassword: Boolean(user.passwordSet),
                // Only shows or hides the Admin page in the app: the server checks again on every admin route.
                isAdmin,
                // Same for the Teaching pages: faculty routes check again on every request.
                isFaculty: isFacultyUser(user),
                facultyAgreementNeeded: facultyAgreementNeeded(user),
                classScanEnrolled,
            }
        });
    } catch (error) {
        serverError(res, 'Loading user data failed', error);
    }
};

export const updateProfile = async (req, res) => {
    try {
        const userId = req.userId;
        const { studentName, program, studyHoursPerDay, sleepHours, hasRegularSleepSchedule, usualSleepStart, usualWakeTime, travelMinutesPerDay, wellbeingGoal, bio } = req.body;

        const updateFields = {};
        if (bio !== undefined) {
            if (String(bio).length > MAX_BIO_LENGTH) {
                return res.json({ success: false, message: `Your bio can be up to ${MAX_BIO_LENGTH} characters.` });
            }
            updateFields.bio = String(bio).trim();
        }
        if (studentName !== undefined) {
            const name = typeof studentName === 'string' ? studentName.trim() : '';
            if (!name) return res.json({ success: false, message: 'Please enter your name.' });
            if (name.length > MAX_NAME_LENGTH) {
                return res.json({ success: false, message: `Your name can be up to ${MAX_NAME_LENGTH} characters.` });
            }
            updateFields.name = name;
        }
        if (program !== undefined) {
            const value = typeof program === 'string' ? program.trim() : '';
            if (!value || value.length > MAX_PROGRAM_LENGTH) {
                return res.json({ success: false, message: `Your program can be up to ${MAX_PROGRAM_LENGTH} characters.` });
            }
            updateFields.program = value;
        }
        const numberInRange = (value, min, max, label) => {
            const number = Number(value);
            if (value === '' || value === null || !Number.isFinite(number) || number < min || number > max) {
                return { error: `${label} must be between ${min} and ${max}.` };
            }
            return { number };
        };
        for (const [key, value, min, max, label] of [
            ['studyHoursPerDay', studyHoursPerDay, 1, 12, 'Study hours per day'],
            ['sleepHours', sleepHours, 4, 12, 'Sleep hours'],
            ['travelMinutesPerDay', travelMinutesPerDay, 0, 240, 'Travel minutes per day'],
        ]) {
            if (value === undefined) continue;
            const { number, error } = numberInRange(value, min, max, label);
            if (error) return res.json({ success: false, message: error });
            updateFields[key] = number;
        }
        if (hasRegularSleepSchedule !== undefined) updateFields.hasRegularSleepSchedule = Boolean(hasRegularSleepSchedule);
        for (const [key, value, label] of [
            ['usualSleepStart', usualSleepStart, 'Bedtime'],
            ['usualWakeTime', usualWakeTime, 'Wake-up time'],
        ]) {
            if (value === undefined) continue;
            if (typeof value !== 'string' || !TIME_PATTERN.test(value)) {
                return res.json({ success: false, message: `${label} must look like 22:30.` });
            }
            updateFields[key] = value;
        }
        if (wellbeingGoal !== undefined) {
            if (!WELLBEING_GOALS.includes(wellbeingGoal)) {
                return res.json({ success: false, message: 'Please pick one of the pace options.' });
            }
            updateFields.wellbeingGoal = wellbeingGoal;
        }

        const updatedUser = await userModel.findByIdAndUpdate(
            userId,
            updateFields,
            { returnDocument: 'after', runValidators: true }
        );

        if (!updatedUser) {
            return res.json({ success: false, message: 'User not found.' });
        }

        res.json({
            success: true,
            message: 'Profile updated successfully',
            userData: {
                name: updatedUser.name,
                bio: updatedUser.bio,
                program: updatedUser.program,
                studyHoursPerDay: updatedUser.studyHoursPerDay,
                sleepHours: updatedUser.sleepHours,
                hasRegularSleepSchedule: updatedUser.hasRegularSleepSchedule,
                usualSleepStart: updatedUser.usualSleepStart,
                usualWakeTime: updatedUser.usualWakeTime,
                travelMinutesPerDay: updatedUser.travelMinutesPerDay,
                wellbeingGoal: updatedUser.wellbeingGoal,
            }
        });
    } catch (error) {
        serverError(res, 'Updating the profile failed', error);
    }
};

// PUT /api/user/avatar  body: { avatar } a small image data URL, or '' to go back to initials.
export const updateAvatar = async (req, res) => {
    try {
        const { avatar } = req.body;
        if (!isValidPicture(avatar)) {
            return res.status(400).json({ success: false, message: 'That picture is too large or is not an image.' });
        }
        const user = await userModel.findByIdAndUpdate(req.userId, { avatar }, { returnDocument: 'after' });
        if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
        res.json({ success: true, avatar: user.avatar });
    } catch (error) {
        serverError(res, 'Updating the avatar failed', error);
    }
};

// GET /api/user/profile/:userId
// The numbers on the profile's stats strip: counts only, never the things themselves.
const profileCounts = async (userId) => {
    const [friends, groups, reviewers, flashcards] = await Promise.all([
        Friend.countDocuments({ $or: [{ user: userId }, { friend: userId }], status: 'accepted' }),
        groupModel.countDocuments({ members: userId }),
        reviewerModel.countDocuments({ owner: userId }),
        flashcardModel.countDocuments({ owner: userId }),
    ]);
    return { friends, groups, reviewers, flashcards };
};

// What another student sees: name, picture, program, bio, counts and how you are connected. Only
// friends and people you share a group with can be looked up, so ids can't be used to browse
// everyone. Email, check-in results and study habits stay private.
export const getPublicProfile = async (req, res) => {
    try {
        const { userId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(404).json({ success: false, message: 'Profile not found.' });
        }

        const [target, friendship, sharedGroups, counts] = await Promise.all([
            userModel.findById(userId).select('name avatar program bio profileTag createdAt'),
            Friend.findOne({
                $or: [{ user: req.userId, friend: userId }, { user: userId, friend: req.userId }],
            }),
            groupModel.find({ members: { $all: [req.userId, userId] } }).select('name'),
            profileCounts(userId),
        ]);
        if (!target) return res.status(404).json({ success: false, message: 'Profile not found.' });

        const isSelf = String(target._id) === req.userId;
        let relation = 'none';
        let requestId = null;
        if (friendship?.status === 'accepted') relation = 'friends';
        else if (friendship?.status === 'pending') {
            relation = String(friendship.user) === req.userId ? 'sent' : 'received';
            if (relation === 'received') requestId = friendship._id;
        }

        if (!isSelf && relation === 'none' && sharedGroups.length === 0) {
            return res.status(403).json({ success: false, message: 'You can only view profiles of friends and people in your groups.' });
        }

        res.json({
            success: true,
            profile: {
                _id: target._id,
                name: target.name,
                avatar: target.avatar,
                program: target.program,
                bio: target.bio,
                profileTag: target.profileTag,
                memberSince: target.createdAt,
                counts,
                relation,
                requestId,
                sharedGroups: sharedGroups.map((g) => ({ _id: g._id, name: g.name })),
            },
        });
    } catch (error) {
        serverError(res, 'Loading the public profile failed', error);
    }
};

// POST /api/user/accept-terms
// Records agreement to the current Terms of Service and Privacy Policy, and to the honesty pledge
// when the body says acceptedPledge: true (a real boolean).
export const acceptTerms = async (req, res) => {
    try {
        const pledge = req.body?.acceptedPledge === true ? pledgeAccepted() : {};
        const user = await userModel.findByIdAndUpdate(
            req.userId,
            { termsVersion: LEGAL_VERSION, termsAcceptedAt: new Date(), ...pledge },
            { returnDocument: 'after' }
        );
        if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
        res.json({ success: true, termsVersion: user.termsVersion });
    } catch (error) {
        serverError(res, 'Accepting the terms failed', error);
    }
};

// An entry's id, optionally followed by `.` and its item count ("2026-11-15.10").
const NOTES_VERSION = /^\d{4}-\d{2}-\d{2}(-\d{1,2})?(\.\d{1,3})?$/;

// POST /api/user/notes-seen
// Records the newest "What's new" entry the student has seen. The server can't see the notes file,
// so it only checks the id's shape.
export const markNotesSeen = async (req, res) => {
    const { version } = req.body;
    if (typeof version !== 'string' || !NOTES_VERSION.test(version)) {
        return res.status(400).json({ success: false, message: 'That update id is not valid.' });
    }
    try {
        const user = await userModel.findByIdAndUpdate(
            req.userId,
            { seenNotesVersion: version },
            { returnDocument: 'after' }
        );
        if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
        res.json({ success: true, seenNotesVersion: user.seenNotesVersion });
    } catch (error) {
        serverError(res, 'Saving the seen update failed', error);
    }
};

// Each guide action and the update it makes. The date is only set the first time for welcome-done.
const GUIDE_ACTIONS = {
    'welcome-done': () => ({ filter: { 'guide.welcomeDoneAt': null }, set: { 'guide.welcomeDoneAt': new Date() } }),
    'setup-hide': () => ({ filter: {}, set: { 'guide.setupHiddenAt': new Date() } }),
    'setup-show': () => ({ filter: {}, set: { 'guide.setupHiddenAt': null } }),
};

// POST /api/user/guide
// Saves one guide step for the signed-in student and answers with the new flags.
export const saveGuide = async (req, res) => {
    const action = req.body?.action;
    if (typeof action !== 'string' || !Object.hasOwn(GUIDE_ACTIONS, action)) {
        return res.status(400).json({ success: false, message: "That isn't a guide action." });
    }
    try {
        const { filter, set } = GUIDE_ACTIONS[action]();
        // welcome-done keeps its first date: when it's already set the filter misses, so read the user instead.
        const user = await userModel.findOneAndUpdate({ _id: req.userId, ...filter }, { $set: set }, { returnDocument: 'after' })
            ?? await userModel.findById(req.userId);
        if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
        res.json({ success: true, guide: guideFlags(user) });
    } catch (error) {
        serverError(res, 'Saving the guide state failed', error);
    }
};

// GET /api/user/setup
// Which Get started steps the student has done. Plain booleans, worked out from what they own.
export const getSetup = async (req, res) => {
    try {
        const user = await userModel.findById(req.userId);
        if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
        const steps = await setupSteps(req.userId, user);
        const done = Object.values(steps).every(Boolean);
        if (done && !user.guide?.setupDoneAt) {
            // The filter makes this safe when two tabs finish at once: only the first one writes.
            await userModel.updateOne({ _id: req.userId, 'guide.setupDoneAt': null }, { $set: { 'guide.setupDoneAt': new Date() } });
        }
        res.json({ success: true, steps, done });
    } catch (error) {
        serverError(res, 'Loading the setup steps failed', error);
    }
};

const DELETE_ACCOUNT_RATE = { limit: 5, windowMs: 15 * 60 * 1000 };
const GOOGLE_PROOF_MAX_AGE_MS = 5 * 60 * 1000;

// Why the proof doesn't confirm it's the account's owner, or null when it does. An account with a
// password of its own only takes that password; one without (Google sign-up) only takes its Google account.
const proofProblem = async (user, { password, googleCredential }) => {
    if (user.passwordSet) {
        if (typeof password !== 'string' || !password) return { message: 'Enter your password.' };
        if (!(await bcrypt.compare(password, user.password))) return { code: 'wrong_password', message: "That password isn't right." };
        return null;
    }
    if (typeof googleCredential !== 'string' || !googleCredential) return { message: 'Confirm with Google first.' };
    if (!user.googleId) return { message: 'Set a password first, then delete your account.' };
    let payload;
    try {
        payload = (await verifyGoogleIdToken(googleCredential)).getPayload();
    } catch (error) {
        console.error('deleteAccount Google check failed:', error.message);
        return { message: "Google couldn't confirm it's you. Try again." };
    }
    // A fresh sign-in only: an old token someone kept can't stand in for confirming now.
    const ageMs = Date.now() - (payload?.iat ?? 0) * 1000;
    if (ageMs > GOOGLE_PROOF_MAX_AGE_MS) {
        return { code: 'wrong_google', message: "Google couldn't confirm it's you. Try again." };
    }
    if (payload?.sub !== user.googleId) {
        return { code: 'wrong_google', message: "That Google account isn't the one on this StressCare account." };
    }
    return null;
};

// DELETE /api/user/account  body: { password } or { googleCredential }
// Deletes the signed-in student's account (utils/accountDeletion.js) and signs them out. On a failure the
// session stays, so they can try again straight away.
export const deleteAccount = async (req, res) => {
    // Counted before checking, so right and wrong tries both count.
    if (!hit(`delete-account:${req.userId}`, DELETE_ACCOUNT_RATE).ok) {
        return res.status(429).json({ success: false, message: 'Too many tries. Wait 15 minutes and try again.' });
    }
    try {
        // A double click runs once: the second request waits, then finds no account.
        await withUserLock(`account:${req.userId}`, async () => {
            const user = await userModel.findById(req.userId);
            if (!user) {
                clearSessionCookie(res);
                return res.status(404).json({ success: false, message: 'This account no longer exists.' });
            }
            const problem = await proofProblem(user, req.body ?? {});
            if (problem) return res.status(400).json({ success: false, ...problem });

            const refused = await withoutLosingLastAdmin(user._id, () => deleteAccountData(user._id));
            if (refused) return res.status(refused.status).json({ success: false, message: refused.message });
            clearSessionCookie(res);
            res.json({ success: true });
        });
    } catch (error) {
        console.error('deleteAccount error:', error);
        res.status(500).json({ success: false, message: "We couldn't finish deleting your account. Try again." });
    }
};
