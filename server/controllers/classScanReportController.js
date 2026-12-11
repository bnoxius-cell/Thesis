import scanMatchModel from '../models/scanMatchModel.js';
import facultyClassModel from '../models/facultyClassModel.js';
import classScanModel, { SCAN_MOMENTS, SCAN_NOTE_MAX } from '../models/classScanModel.js';
import classScanResultModel from '../models/classScanResultModel.js';
import { PHOTO_DAYS, bandFor, compareToUsualInClass, scanResultsFrom } from '../utils/classScan.js';
import { scanGapRefusal } from '../utils/classMood.js';
import { consentingStudents } from '../utils/classScanConsent.js';
import { deleteScans } from '../utils/classCascade.js';
import {
    photoKeptUntil, scanReport, scanSummaries, sendScanPhotoLink, sendScanReport,
} from '../utils/classScanReports.js';
import { filesAvailability } from '../utils/fileLimits.js';
import { sendFileError } from '../utils/fileResponse.js';
import { removeFiles, storeFile } from '../utils/storedFiles.js';
import { isId, serverError } from '../utils/httpErrors.js';
import {
    NO_CLASS, claimMode, fail, ownClass, ownMembership, textFrom, visibleToStudents,
} from './classController.js';

// Saving class scans and reading them back (plan 44, batch C3). Teacher routes run behind requireFaculty
// and find scans only through the teacher's own class; a student sees only their own rows, never a photo.

const NO_SCAN = 'Scan not found.';
const TOKEN_PATTERN = /^[0-9a-f]{64}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const SCAN_EXPIRED = 'This scan expired or was already saved. Scan the class again.';
const CHOICE_CHANGED = "Someone's choice changed. Scan again.";
const NOBODY_MATCHED = "Nobody in this photo is in the class scans, so there's nothing to save.";

const scanAgain = (res, message) => res.status(409).json({ success: false, code: 'scan_again', message });

// The text fields of a scan upload: { fields: { token, moment, note, results } } or { error }.
const scanFieldsFrom = (body) => {
    if (typeof body?.matchToken !== 'string' || !TOKEN_PATTERN.test(body.matchToken)) return { error: 'Scan the class again.' };
    if (!SCAN_MOMENTS.includes(body.moment)) return { error: 'Choose when the scan was taken.' };
    const note = textFrom(body.note, { label: 'note', max: SCAN_NOTE_MAX, required: false, allowEmpty: true });
    if (note.error) return { error: note.error };
    let results;
    try {
        results = JSON.parse(body.results);
    } catch {
        return { error: "The scan's results couldn't be read. Scan the class again." };
    }
    return { fields: { token: body.matchToken, moment: body.moment, note: note.value ?? '', results } };
};

// Whether every student the token names is still in the class's scans.
const everyoneStillIn = async (classId, matches) => {
    const consenting = await consentingStudents(classId, matches.map(({ student }) => student));
    return matches.every(({ student }) => consenting.has(String(student)));
};

const resultRow = (scan, { face, student, ...numbers }) => ({
    scan: scan._id, class: scan.class, student, ...numbers, ...bandFor(numbers),
});

// The scan row, its photo (unless files are off) and a result row per matched face. Anything that fails
// takes back what was already written, so a refused save leaves nothing behind.
const storeScan = async ({ teacherId, classId, fields, results, photo, now }) => {
    const scan = await classScanModel.create({
        class: classId, faculty: teacherId, moment: fields.moment, note: fields.note, facesMatched: results.length,
    });
    let file = null;
    try {
        if (filesAvailability().on) {
            file = await storeFile({
                ownerId: teacherId,
                scope: 'classScan',
                refs: { scan: scan._id },
                file: { buffer: photo.buffer, name: 'class-scan.jpg', ext: 'jpg', mimeType: 'image/jpeg', width: photo.width, height: photo.height },
                now,
            });
            scan.photo = file._id;
            scan.photoExpiresAt = new Date(now.getTime() + PHOTO_DAYS * DAY_MS);
            await scan.save();
        }
        await classScanResultModel.insertMany(results.map((result) => resultRow(scan, result)));
        return scan;
    } catch (error) {
        if (file) await removeFiles({ _id: file._id });
        await deleteScans({ _id: scan._id });
        throw error;
    }
};

// POST /api/classes/teaching/:id/scans (multipart: photo, matchToken, moment, note, results; see
// utils/classScanUpload.js): saves a scan from a match token, once. Everyone the token names must still be
// in the class's scans, checked before and again after saving, so a photo with someone clear is never kept
// after they withdrew. The token is claimed last, and given back if saving fails, so a refusal never
// costs the teacher their scan.
export const saveScan = async (req, res) => {
    const { fields, error } = scanFieldsFrom(req.body);
    if (error) return fail(res, 400, error);
    let claimed = null;
    try {
        const found = await ownClass(req, req.params.id);
        if (!found) return fail(res, 404, NO_CLASS);
        const gap = scanGapRefusal(found.lastMoodAt);
        if (gap) return res.status(409).json(gap);
        const now = new Date();
        const match = await scanMatchModel.findOne({
            token: fields.token, faculty: req.faculty._id, class: found._id, usedAt: null, expiresAt: { $gt: now },
        }).lean();
        if (!match) return scanAgain(res, SCAN_EXPIRED);
        const forgetToken = () => scanMatchModel.deleteOne({ _id: match._id });
        if (match.choiceChanged) {
            await forgetToken();
            return scanAgain(res, CHOICE_CHANGED);
        }
        // Nobody to keep the photo for, and no withdrawal could ever delete it.
        if (!match.matches.length) {
            await forgetToken();
            return fail(res, 400, NOBODY_MATCHED);
        }
        const checked = scanResultsFrom(fields.results, match.matches);
        if (checked.error) return fail(res, checked.status, checked.error);

        if (!(await everyoneStillIn(found._id, match.matches))) {
            await forgetToken();
            return scanAgain(res, CHOICE_CHANGED);
        }
        claimed = await scanMatchModel.findOneAndUpdate(
            { _id: match._id, usedAt: null, choiceChanged: { $ne: true } },
            { $set: { usedAt: now } },
        );
        if (!claimed) return scanAgain(res, SCAN_EXPIRED);
        if (!(await claimMode(found._id, req.faculty._id, { field: 'lastScanAt', other: 'lastMoodAt' }, now))) {
            await scanMatchModel.updateOne({ _id: claimed._id }, { $set: { usedAt: null } });
            const current = await ownClass(req, req.params.id);
            if (!current) return fail(res, 404, NO_CLASS);
            return res.status(409).json(scanGapRefusal(current.lastMoodAt));
        }

        const scan = await storeScan({
            teacherId: req.faculty._id, classId: found._id, fields, results: checked.results, photo: req.classPhoto, now,
        });
        // Someone withdrew, or the class was deleted, while this was saving.
        if (!(await facultyClassModel.exists({ _id: found._id })) || !(await everyoneStillIn(found._id, match.matches))) {
            // A class deletion may have read the scan before its photo and results were on it.
            if (scan.photo) await removeFiles({ _id: scan.photo });
            await classScanResultModel.deleteMany({ scan: scan._id });
            await deleteScans({ _id: scan._id });
            await forgetToken();
            return scanAgain(res, CHOICE_CHANGED);
        }
        await facultyClassModel.updateOne({ _id: found._id }, { $max: { lastScanAt: scan.createdAt } });
        const { report } = await scanReport(scan);
        res.status(201).json({
            success: true,
            report,
            photoSaved: Boolean(scan.photo),
            ...(!scan.photo && { message: "Files are off right now, so the photo wasn't kept. The results were saved." }),
        });
    } catch (err) {
        if (claimed) {
            await scanMatchModel.updateOne({ _id: claimed._id }, { $set: { usedAt: null } })
                .catch((releaseError) => console.error('Giving back a class scan token failed:', releaseError));
        }
        sendFileError(res, err, 'Saving a class scan failed');
    }
};

// GET /api/classes/teaching/:id/scans: the class's scans, newest first.
export const listScans = async (req, res) => {
    try {
        const found = await ownClass(req, req.params.id);
        if (!found) return fail(res, 404, NO_CLASS);
        const scans = await classScanModel.find({ class: found._id }).sort({ createdAt: -1 }).lean();
        res.json({ success: true, scans: await scanSummaries(scans) });
    } catch (error) {
        serverError(res, 'Loading class scans failed', error);
    }
};

// A route on one of the teacher's own scans: `handler(req, res, scan)` runs only when the class is theirs
// and the scan is in it; anything else answers 404.
const onOwnScan = (handler, label) => async (req, res) => {
    try {
        const found = await ownClass(req, req.params.id);
        const scan = found && isId(req.params.scanId)
            ? await classScanModel.findOne({ _id: req.params.scanId, class: found._id }).lean()
            : null;
        if (!scan) return fail(res, 404, NO_SCAN);
        await handler(req, res, scan);
    } catch (error) {
        serverError(res, label, error);
    }
};

const asTeacher = (req) => ({ actor: req.faculty._id, actorRole: 'faculty' });

// GET /api/classes/teaching/:id/scans/:scanId: the report, logged.
export const getScan = onOwnScan(
    (req, res, scan) => sendScanReport(res, scan, asTeacher(req)),
    'Loading a class scan failed',
);

// POST /api/classes/teaching/:id/scans/:scanId/photo-link: one short-lived link, logged.
export const getScanPhotoLink = onOwnScan(
    (req, res, scan) => sendScanPhotoLink(res, scan, asTeacher(req)),
    'Loading a class scan failed',
);

// DELETE /api/classes/teaching/:id/scans/:scanId: the scan, its results and its photo. The access log stays.
export const removeScan = onOwnScan(async (req, res, scan) => {
    await deleteScans({ _id: scan._id });
    res.json({ success: true });
}, 'Deleting a class scan failed');

// GET /api/classes/mine/:id/results: the student's own rows from each scan of the class, newest first,
// each against their own earlier ones. Never the photo or anyone else's rows.
export const listMyResults = async (req, res) => {
    if (!isId(req.params.id)) return fail(res, 404, NO_CLASS);
    try {
        const membership = await ownMembership(req.userId, req.params.id);
        if (!membership || !visibleToStudents(membership.class)) return fail(res, 404, NO_CLASS);
        const rows = (await classScanResultModel.find({ class: req.params.id, student: req.userId })
            .sort({ createdAt: -1 })
            .populate('scan', 'moment note photo photoExpiresAt createdAt')
            .lean())
            .filter(({ scan }) => scan);
        const results = rows.map((row, index) => ({
            scanId: String(row.scan._id),
            date: row.scan.createdAt,
            moment: row.scan.moment,
            note: row.scan.note,
            band: row.band,
            usual: compareToUsualInClass(row.tension, rows.slice(index + 1).map(({ tension }) => tension)),
            photoKeptUntil: photoKeptUntil(row.scan),
        }));
        res.json({ success: true, results });
    } catch (error) {
        serverError(res, 'Loading your class scan results failed', error);
    }
};
