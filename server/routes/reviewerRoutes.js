import express from 'express';
import multer from 'multer';
import userAuth from '../middleware/userAuth.js';
import {
    createReviewer, getReviewers, getReviewer, getReviewerStatus, updateReviewer, regenerateReviewer, requestTargeted, deleteReviewer,
    startSession, getSession, answerQuestion, finishSession, getProgress,
} from '../controllers/reviewerController.js';
import {
    BODY_OVERHEAD_BYTES, MAX_PICTURES, MAX_SOURCES, MAX_SOURCE_BYTES, MAX_SOURCES_BYTES, SourceError, bodyDeadlineMs, sendSourceError,
    slotlessReads, sourceSlots,
} from '../utils/reviewerSource.js';
import { sendFileError, takeBurst } from '../utils/fileResponse.js';
import { getFileLimits } from '../utils/fileLimits.js';
import { addHits } from '../utils/rateLimit.js';

// Notes arrive as a text field of at most 100,000 characters; this leaves room for multi-byte ones.
const MAX_FIELD_BYTES = 512 * 1024;

// For an answer sent before the body is read, or while it is still arriving: Node closes the
// connection after it instead of reading the rest of a body nobody needs (a chunked one could
// otherwise keep it busy until the server's own timeout).
const closeAfterAnswer = (res) => res.set('Connection', 'close');

const refuse = (res, error) => {
    closeAfterAnswer(res);
    sendSourceError(res, error);
};

// For turning down an upload our own page sends (busy, or too many tries). Closing with part of the
// body unread resets the connection, and the browser then reports a network error instead of the
// answer. So the body is thrown away as it comes, never kept, and `answer` runs once it is all in. A
// sender slower than an accepted upload may be (bodyDeadlineMs) is answered and cut off then. Only for
// use after bodyCap, which limits how much there is to read.
const answerAfterBody = (req, res, answer) => {
    closeAfterAnswer(res);
    const finish = () => {
        clearTimeout(deadline);
        if (!res.headersSent) answer();
    };
    const deadline = setTimeout(finish, bodyDeadlineMs(Number(req.headers['content-length'])));
    req.once('end', finish);
    res.once('close', () => clearTimeout(deadline));
    // A body someone else already read (a JSON one) never ends again.
    if (req.readableEnded) return finish();
    req.resume();
};

const refuseAfterBody = (req, res, error) => answerAfterBody(req, res, () => sendSourceError(res, error));

// The length is checked up front, so a body that is too big is never buffered. Node holds the
// sender to the length it announced, and a chunked body has none to check, so it is refused.
const bodyCap = (req, res, next) => {
    const length = Number(req.headers['content-length']);
    if (!Number.isSafeInteger(length) || length < 0) return refuse(res, new SourceError('no_length'));
    if (length > MAX_SOURCES_BYTES + BODY_OVERHEAD_BYTES) return refuse(res, new SourceError('too_big_together'));
    next();
};

// Small enough to read beside a slot the student already holds: pasted notes, picked file ids or a
// few photos, never a real set of files.
const SLOTLESS_BODY_BYTES = MAX_FIELD_BYTES + 64 * 1024;

const burstKey = (req) => `reviewer:${req.userId}`;

// Counted before the body is read. A file refused as unreadable costs no daily charge, so this is
// what stops a student from making the server unpack file after file.
const reviewerBurst = (req, res, next) => {
    try {
        takeBurst(res, burstKey(req), getFileLimits().reviewerBurst);
    } catch (error) {
        return answerAfterBody(req, res, () => sendFileError(res, error));
    }
    next();
};

// A body that ran out of time, was dropped half-way, or took more than half its deadline held a slot
// while sending little. It uses up half the window's tries, so a student gets two such tries per
// window. Trickling is still possible, but each try holds the slot for at most its deadline (short
// for a small body), and holding one longer means really sending the bytes the body announced.
const chargeStalledUpload = (req) => {
    const rule = getFileLimits().reviewerBurst;
    addHits(burstKey(req), rule, Math.ceil(rule.limit / 2) - 1);
};

// Only a couple of requests hold file bytes at once, and one student holds at most one of them. Until
// createReviewer starts, the slot goes back when the response is closed (refused, too slow, or dropped
// while the body was arriving). From then on it is held until createReviewer settles, even if the
// student leaves, because the files are still being read. A job that still holds picture bytes after
// the answer takes the slot over with res.locals.keepSlot() and releases it itself.
// A student who already holds one may still send a small body, one at a time, read beside it (a
// slotlessReads slot, held the same way) so a double submit gets the first reviewer back
// (createReviewer refuses anything else as busy_you).
const takeSourceSlot = (req, res, next) => {
    const holdsOne = sourceSlots.holds(req.userId);
    if (holdsOne && Number(req.headers['content-length']) > SLOTLESS_BODY_BYTES) return refuseAfterBody(req, res, new SourceError('busy_you'));
    const release = (holdsOne ? slotlessReads : sourceSlots).take(req.userId);
    if (!release) return refuseAfterBody(req, res, new SourceError(holdsOne ? 'busy_you' : 'busy'));
    res.locals.slotHeldElsewhere = holdsOne;
    const slot = { release, started: false, closed: false, kept: false };
    res.locals.sourceSlot = slot;
    res.locals.keepSlot = () => {
        slot.kept = true;
        return release;
    };
    res.once('close', () => {
        slot.closed = true;
        if (!slot.started) release();
    });
    next();
};

const holdingSourceSlot = (handler) => async (req, res) => {
    const slot = res.locals.sourceSlot;
    // The student left as the body finished arriving: nobody is waiting, and the slot is already back.
    if (slot.closed) return;
    slot.started = true;
    try {
        await handler(req, res);
    } finally {
        if (!slot.kept) slot.release();
    }
};

// The files are kept in memory only long enough to pull their text out. Render's free tier has no
// lasting disk, and the files themselves are never stored. What a file really is comes from its
// bytes (createReviewer), so there is no file filter. `pdf` is the field the old client sends. A PDF read
// in the browser comes as `pdfText` and `pdfPages` instead of the file.
const MAX_FILE_PARTS = 2 * MAX_SOURCES + MAX_PICTURES;
const MAX_FIELDS = 12;
const parseSources = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_SOURCE_BYTES, files: MAX_FILE_PARTS, fields: MAX_FIELDS, fieldSize: MAX_FIELD_BYTES, parts: MAX_FILE_PARTS + MAX_FIELDS + 8 },
}).fields([
    { name: 'files', maxCount: MAX_SOURCES },
    { name: 'pdf', maxCount: 1 },
    { name: 'pdfText', maxCount: MAX_SOURCES },
    { name: 'pdfPages', maxCount: MAX_PICTURES },
]);

// Multer's own errors would otherwise reach Express's default HTML error page.
const uploadError = (error) => {
    if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') return new SourceError('file_too_big');
        if (error.code === 'LIMIT_UNEXPECTED_FILE' && error.field === 'pdfPages') return new SourceError('too_many_pictures');
        if (error.code === 'LIMIT_FILE_COUNT' || (error.code === 'LIMIT_UNEXPECTED_FILE' && ['files', 'pdfText'].includes(error.field))) {
            return new SourceError('too_many_files');
        }
        if (error.code === 'LIMIT_FIELD_VALUE' && error.field === 'notes') return new SourceError('notes_long');
    }
    return new SourceError('bad_upload');
};

// The whole body has to arrive within its deadline (bodyDeadlineMs). One trickled in slower is
// answered and its connection closed, which ends multer's read as well. Multer drains the body before
// it reports an error of its own, so an error with the body still incomplete means the student dropped it.
const uploadSources = (req, res, next) => {
    const allowedMs = bodyDeadlineMs(Number(req.headers['content-length']));
    const started = Date.now();
    let timedOut = false;
    const deadline = setTimeout(() => {
        timedOut = true;
        chargeStalledUpload(req);
        refuse(res, new SourceError('slow_upload'));
    }, allowedMs);
    parseSources(req, res, (error) => {
        clearTimeout(deadline);
        const dropped = error && !req.complete;
        const slow = Date.now() - started > allowedMs / 2;
        if (!timedOut && (dropped || slow)) chargeStalledUpload(req);
        if (res.headersSent) return;
        if (error) return sendSourceError(res, uploadError(error));
        next();
    });
};

const reviewerRouter = express.Router();

// userAuth runs first so nobody signed out gets a file buffered; the size, burst and slot checks are
// decided before multer reads anything.
reviewerRouter.post('/', userAuth, bodyCap, reviewerBurst, takeSourceSlot, uploadSources, holdingSourceSlot(createReviewer));
reviewerRouter.get('/', userAuth, getReviewers);

reviewerRouter.get('/:reviewerId', userAuth, getReviewer);
reviewerRouter.get('/:reviewerId/status', userAuth, getReviewerStatus);
reviewerRouter.patch('/:reviewerId', userAuth, updateReviewer);
reviewerRouter.post('/:reviewerId/regenerate', userAuth, regenerateReviewer);
reviewerRouter.post('/:reviewerId/targeted', userAuth, requestTargeted);
reviewerRouter.delete('/:reviewerId', userAuth, deleteReviewer);
reviewerRouter.get('/:reviewerId/progress', userAuth, getProgress);

reviewerRouter.post('/:reviewerId/sessions', userAuth, startSession);
reviewerRouter.get('/:reviewerId/sessions/:sessionId', userAuth, getSession);
reviewerRouter.post('/:reviewerId/sessions/:sessionId/answer', userAuth, answerQuestion);
reviewerRouter.post('/:reviewerId/sessions/:sessionId/finish', userAuth, finishSession);

export default reviewerRouter;
