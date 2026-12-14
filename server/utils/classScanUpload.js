// The door for saving a class photo (a class scan, plan 44 batch C3, a class mood, plan 46, or a class
// session, plan 51), after userAuth and requireFaculty.
// The cheap refusals come first, so a body is only read for a teacher within the burst limit whose upload
// declares a small enough length; then multer holds the photo in memory and its bytes are checked. The
// controller gets the checked photo in `req.classPhoto` and the text fields in `req.body`. The photo is
// never logged.
import multer from 'multer';
import { MAX_MOOD_PHOTO_BYTES, MAX_MOOD_PHOTO_SIDE } from './classMood.js';
import { imageInfo } from './imageInfo.js';
import { hit } from './rateLimit.js';

const MIB = 1024 * 1024;
export const MAX_SCAN_PHOTO_BYTES = 2 * MIB;
export const MAX_SCAN_PHOTO_SIDE = 2560;
// What a body may hold beside the photo and its largest field: the short fields and the multipart framing.
const BODY_HEADROOM_BYTES = 16 * 1024;
const SAVE_RATE = { limit: 5, windowMs: 60 * 1000 };

// Answers before (or instead of) reading the body. Draining it lets the client get the answer instead of
// a broken connection.
const refuse = (req, res, status, message) => {
    req.resume();
    res.status(status).json({ success: false, message });
};

const isJpeg = (buffer) => buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;

// The middleware for one kind of class photo upload: at most `maxBytes` and `maxSide`, with at most
// `fields` text fields of `fieldBytes` each. `rateKey` names its burst limit; `tooMany` and `failed` are
// what the teacher reads when that limit or the upload itself fails.
const classPhotoUpload = ({ rateKey, tooMany, maxBytes, maxSide, fields, fieldBytes, failed }) => {
    const tooBig = `That photo is too big. The limit is ${maxBytes / MIB} MB.`;

    const limitBurst = (req, res, next) => (hit(`${rateKey}:${req.faculty._id}`, SAVE_RATE).ok
        ? next()
        : refuse(req, res, 429, tooMany));

    // Chunked bodies have no length to check up front, so they are refused.
    const requireLength = (req, res, next) => {
        const length = Number(req.headers['content-length']);
        if (!Number.isSafeInteger(length) || length <= 0) return refuse(req, res, 400, failed);
        if (length > maxBytes + fieldBytes + BODY_HEADROOM_BYTES) {
            return refuse(req, res, 413, tooBig);
        }
        next();
    };

    const parsePhoto = multer({
        storage: multer.memoryStorage(),
        limits: { fileSize: maxBytes, files: 1, fields, fieldSize: fieldBytes, parts: fields + 1 },
    }).single('photo');

    // Multer's own errors would otherwise reach Express's default HTML error page.
    const readBody = (req, res, next) => parsePhoto(req, res, (error) => {
        if (res.headersSent) return;
        // A photo just over the limit passes the length check (which allows for the fields) and stops here.
        if (error?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ success: false, message: tooBig });
        if (error) return res.status(400).json({ success: false, message: failed });
        next();
    });

    // A JPEG by its bytes (never by the name or type the browser sent), with a readable header no wider or
    // taller than `maxSide`.
    const checkPhoto = (req, res, next) => {
        const buffer = req.file?.buffer;
        const size = buffer && isJpeg(buffer) ? imageInfo(buffer) : null;
        if (!size || Math.max(size.width, size.height) > maxSide) {
            return res.status(400).json({
                success: false,
                message: `Send the photo as a JPEG no more than ${maxSide} pixels on its longest side.`,
            });
        }
        req.classPhoto = { buffer, ...size };
        next();
    };

    return [limitBurst, requireLength, readBody, checkPhoto];
};

export const classScanUpload = classPhotoUpload({
    rateKey: 'class-scan-save',
    tooMany: 'Too many scans. Wait a minute and try again.',
    maxBytes: MAX_SCAN_PHOTO_BYTES,
    maxSide: MAX_SCAN_PHOTO_SIDE,
    fields: 4,
    fieldBytes: 32 * 1024,
    failed: "The scan didn't go through. Try again.",
});

// One field beside the photo: `reading`, the JSON of the totals and the teacher's confirmation.
export const classMoodUpload = classPhotoUpload({
    rateKey: 'class-mood',
    tooMany: 'Too many readings. Wait a minute and try again.',
    maxBytes: MAX_MOOD_PHOTO_BYTES,
    maxSide: MAX_MOOD_PHOTO_SIDE,
    fields: 1,
    fieldBytes: 4 * 1024,
    failed: "The reading didn't save. Try again.",
});

// One field beside the photo: `sample`, the JSON of its counts.
export const classSessionUpload = classPhotoUpload({
    rateKey: 'class-session-photo',
    tooMany: 'Too many photos. Wait a minute and try again.',
    maxBytes: MAX_MOOD_PHOTO_BYTES,
    maxSide: MAX_MOOD_PHOTO_SIDE,
    fields: 1,
    fieldBytes: 1024,
    failed: "The photo didn't save. Try again.",
});
