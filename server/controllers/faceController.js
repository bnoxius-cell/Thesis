import faceReadingModel from '../models/faceReadingModel.js';
import userModel from '../models/userModel.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
import { manilaDay, manilaStart } from '../utils/activity.js';
import { FACE_CONSENT_VERSION, DAILY_READING_LIMIT, UNKNOWN_CHECKIN, readingFrom } from '../utils/faceCheck.js';
import { isId, serverError } from '../utils/httpErrors.js';

const CHECKIN_MODELS = Object.freeze({ pss: PSSResponse, who: WHOResponse });
const DEFAULT_LIST = 20;
const MAX_LIST = 100;
const NO_CONSENT = 'Turn on the face check first.';
const NO_READING = 'Reading not found.';

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const hasConsent = (userId, consentAt) => userModel.exists({ _id: userId, faceConsentAt: consentAt });
const toPublic = ({ tension, blinkPerMin, quality, createdAt }) => ({ tension, blinkPerMin, quality, createdAt });

// POST /api/face/consent { version }: turns the face check on. The version must be the consent
// text the server knows, so the record says exactly what the student agreed to.
export const giveConsent = async (req, res) => {
    if (req.body?.version !== FACE_CONSENT_VERSION) {
        return fail(res, 400, 'Reload the page to see the latest face check details, then turn it on again.');
    }
    try {
        const user = await userModel.findByIdAndUpdate(
            req.userId,
            { faceConsentAt: new Date(), faceConsentVersion: FACE_CONSENT_VERSION },
            { returnDocument: 'after' },
        ).select('faceConsentAt');
        if (!user) return fail(res, 404, 'User not found.');
        res.json({ success: true, faceConsentAt: user.faceConsentAt });
    } catch (error) {
        serverError(res, 'Turning on the face check failed', error);
    }
};

// DELETE /api/face/consent: turns it off and deletes every reading. Consent goes first, so no
// new reading can be saved while the old ones are being deleted.
export const withdrawConsent = async (req, res) => {
    try {
        const { matchedCount } = await userModel.updateOne({ _id: req.userId }, { faceConsentAt: null, faceConsentVersion: null });
        if (!matchedCount) return fail(res, 404, 'User not found.');
        const { deletedCount } = await faceReadingModel.deleteMany({ user: req.userId });
        res.json({ success: true, deleted: deletedCount });
    } catch (error) {
        serverError(res, 'Turning off the face check failed', error);
    }
};

// POST /api/face/readings: saves one reading's numbers, with consent, up to a daily limit. Answers with
// the reading and its id, so the result screen can delete it again.
export const saveReading = async (req, res) => {
    const { reading, error, status } = readingFrom(req.body);
    if (error) return fail(res, status, error);
    try {
        const userId = req.userId;
        const user = await userModel.findById(userId).select('faceConsentAt').lean();
        if (!user) return fail(res, 404, 'User not found.');
        if (!user.faceConsentAt) return fail(res, 403, NO_CONSENT);

        const { checkIn } = reading;
        if (checkIn && !(await CHECKIN_MODELS[checkIn.kind].exists({ _id: checkIn.id, user: userId }))) {
            return fail(res, 400, UNKNOWN_CHECKIN);
        }
        const todayFilter = { user: userId, createdAt: { $gte: manilaStart(manilaDay()) } };
        const limitMessage = `That's ${DAILY_READING_LIMIT} face checks today. Try again tomorrow.`;
        if ((await faceReadingModel.countDocuments(todayFilter)) >= DAILY_READING_LIMIT) {
            return fail(res, 429, limitMessage);
        }

        const saved = await faceReadingModel.create({ user: userId, ...reading });
        // Turned off (or off and on again) while this was saving: the deletion may have run before it
        // landed, so it goes now. The same consent record must still be in place.
        if (!(await hasConsent(userId, user.faceConsentAt))) {
            await faceReadingModel.deleteOne({ _id: saved._id });
            return fail(res, 403, NO_CONSENT);
        }
        // Several saves at once can all pass the count above, so check again after saving.
        if ((await faceReadingModel.countDocuments(todayFilter)) > DAILY_READING_LIMIT) {
            await faceReadingModel.deleteOne({ _id: saved._id });
            return fail(res, 429, limitMessage);
        }
        res.status(201).json({ success: true, id: saved._id, reading: toPublic(saved) });
    } catch (error) {
        serverError(res, 'Saving a face reading failed', error);
    }
};

// GET /api/face/readings?limit=20: the student's own readings, newest first.
export const listReadings = async (req, res) => {
    const { limit } = req.query;
    const count = limit === undefined ? DEFAULT_LIST : Number(limit);
    if (!Number.isInteger(count) || count < 1 || count > MAX_LIST) {
        return fail(res, 400, `Ask for 1 to ${MAX_LIST} readings.`);
    }
    try {
        const readings = await faceReadingModel
            .find({ user: req.userId })
            .sort({ createdAt: -1, _id: -1 })
            .limit(count)
            .select('tension blinkPerMin quality createdAt')
            .lean();
        res.json({ success: true, readings: readings.map(toPublic) });
    } catch (error) {
        serverError(res, 'Loading face readings failed', error);
    }
};

// DELETE /api/face/readings/:id: deletes one of the student's own readings. Someone else's answers 404,
// the same as one that doesn't exist.
export const deleteReading = async (req, res) => {
    const { id } = req.params;
    if (!isId(id)) return fail(res, 404, NO_READING);
    try {
        const { deletedCount } = await faceReadingModel.deleteOne({ _id: id, user: req.userId });
        if (!deletedCount) return fail(res, 404, NO_READING);
        res.json({ success: true });
    } catch (error) {
        serverError(res, 'Deleting a face reading failed', error);
    }
};

// DELETE /api/face/readings: deletes every reading and leaves the face check on.
export const deleteReadings = async (req, res) => {
    try {
        const { deletedCount } = await faceReadingModel.deleteMany({ user: req.userId });
        res.json({ success: true, deleted: deletedCount });
    } catch (error) {
        serverError(res, 'Deleting face readings failed', error);
    }
};
