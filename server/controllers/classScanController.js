import crypto from 'node:crypto';
import userModel from '../models/userModel.js';
import classMemberModel from '../models/classMemberModel.js';
import faceTemplateModel from '../models/faceTemplateModel.js';
import scanMatchModel, { MATCH_TOKEN_MINUTES } from '../models/scanMatchModel.js';
import {
    CLASS_SCAN_CONSENT_VERSION, ENROL_DESCRIPTORS, MAX_FACES, enrolmentProblem, matchFaces,
} from '../utils/classScan.js';
import { scanGapRefusal } from '../utils/classMood.js';
import { templateKey, sealDescriptor, openDescriptor, descriptorFromBase64 } from '../utils/faceTemplates.js';
import { optOutOfClassScans, unenrolStudent } from '../utils/classCascade.js';
import { OPTED_IN, enrolmentFilter } from '../utils/classScanConsent.js';
import { hit } from '../utils/rateLimit.js';
import { isId, serverError } from '../utils/httpErrors.js';
import {
    NO_CLASS, fail, ownClass, ownMembership, studentRefusal, visibleToStudents,
} from './classController.js';

// Class face scans (plan 44, batch C2): a student enrols their face and chooses, class by class, to be in
// its scans; a teacher's device sends the face descriptors from a class photo and the server says which
// faces are opted-in students. Descriptors are never sent back, never stored unsealed and never logged.

const MATCH_RATE = { limit: 5, windowMs: 60 * 1000 };
const TOKEN_BYTES = 32;

const notSetUp = (res) => fail(res, 503, "Class scans aren't set up yet.");

// Errors here are logged by name and code only: a message can quote the values that failed.
const faceError = (res, label, error) => serverError(res, label, `${error?.name ?? 'Error'}${error?.code ? ` (${error.code})` : ''}`);

// The enrolment frames, or null unless there are exactly ENROL_DESCRIPTORS readable ones.
const enrolmentDescriptors = (list) => {
    if (!Array.isArray(list) || list.length !== ENROL_DESCRIPTORS) return null;
    const descriptors = list.map(descriptorFromBase64);
    return descriptors.every(Boolean) ? descriptors : null;
};

// The faces of a class photo, [{ face, descriptor }], or null. Face indexes are distinct integers from 0
// to MAX_FACES - 1, so the scan upload can name each face.
const photoFaces = (list) => {
    if (!Array.isArray(list) || !list.length || list.length > MAX_FACES) return null;
    const faces = list.map((item) => ({ face: item?.face, descriptor: descriptorFromBase64(item?.descriptor) }));
    const indexes = new Set(faces.map(({ face }) => face));
    const valid = faces.every(({ face, descriptor }) => descriptor && Number.isInteger(face) && face >= 0 && face < MAX_FACES);
    return valid && indexes.size === faces.length ? faces : null;
};

// GET /api/classes/enrol: whether the student's face is enrolled under the current consent text.
export const getEnrolment = async (req, res) => {
    try {
        const row = await faceTemplateModel.findOne(enrolmentFilter(req.userId)).select('consentAt').lean();
        res.json({ success: true, enrolled: Boolean(row), consentAt: row?.consentAt ?? null });
    } catch (error) {
        serverError(res, 'Loading face enrolment failed', error);
    }
};

// POST /api/classes/enrol { version, adult: true, descriptors: [base64 x3] }: enrols the student's face,
// replacing any earlier enrolment. The frames must be one face that moved a little (not a held-up photo).
export const enrol = async (req, res) => {
    const key = templateKey();
    if (!key) return notSetUp(res);
    const { version, adult, descriptors: sent } = req.body ?? {};
    if (version !== CLASS_SCAN_CONSENT_VERSION) {
        return fail(res, 400, 'Reload the page to see the latest consent text, then agree again.');
    }
    if (adult !== true) return fail(res, 400, 'Class face scans are only for people 18 or older.');
    const descriptors = enrolmentDescriptors(sent);
    if (!descriptors) return fail(res, 400, "Your face pictures couldn't be read. Try again.");
    const problem = enrolmentProblem(descriptors);
    if (problem) return fail(res, 400, problem);

    try {
        const refusal = await studentRefusal(req.userId);
        if (refusal) return fail(res, refusal.status, refusal.message);
        const consentAt = new Date();
        await faceTemplateModel.updateOne(
            { user: req.userId },
            { $set: {
                descriptors: descriptors.map((descriptor) => sealDescriptor(descriptor, key)),
                consentAt,
                consentVersion: CLASS_SCAN_CONSENT_VERSION,
                adultConfirmedAt: consentAt,
            } },
            { upsert: true, runValidators: true },
        );
        // Deleted while enrolling: account deletion may already have run, so the template goes too.
        if (!(await userModel.exists({ _id: req.userId }))) {
            await unenrolStudent(req.userId);
            return fail(res, 404, 'User not found.');
        }
        res.json({ success: true, enrolled: true, consentAt });
    } catch (error) {
        faceError(res, 'Face enrolment failed', error);
    }
};

// DELETE /api/classes/enrol: un-enrols (utils/classCascade.js). Answers the same when not enrolled.
export const unenrol = async (req, res) => {
    try {
        await unenrolStudent(req.userId);
        res.json({ success: true, enrolled: false });
    } catch (error) {
        serverError(res, 'Removing face enrolment failed', error);
    }
};

// PUT /api/classes/mine/:id/scans { optIn, version }: the student's own choice for one class. Opting in
// needs a current enrolment and a class students can see; opting out always works.
export const setClassScans = async (req, res) => {
    const { optIn, version } = req.body ?? {};
    if (typeof optIn !== 'boolean') return fail(res, 400, 'Choose whether to be included.');
    if (optIn && version !== CLASS_SCAN_CONSENT_VERSION) {
        return fail(res, 400, 'Reload the page to see the latest consent text, then agree again.');
    }
    if (!isId(req.params.id)) return fail(res, 404, NO_CLASS);
    try {
        const membership = await ownMembership(req.userId, req.params.id);
        if (!membership) return fail(res, 404, NO_CLASS);
        if (!optIn) {
            await optOutOfClassScans(req.userId, req.params.id);
            return res.json({ success: true, scanOptIn: false });
        }
        if (!visibleToStudents(membership.class)) return fail(res, 404, NO_CLASS);
        if (!(await faceTemplateModel.exists(enrolmentFilter(req.userId)))) {
            return res.status(409).json({ success: false, code: 'needs_enrolment', message: 'Set up class face scans first.' });
        }
        await classMemberModel.updateOne(
            { _id: membership._id },
            { $set: { scanOptInAt: new Date(), scanOptInVersion: CLASS_SCAN_CONSENT_VERSION } },
        );
        res.json({ success: true, scanOptIn: true });
    } catch (error) {
        serverError(res, 'Changing class scans failed', error);
    }
};

// The class's students who may be matched: opted in and enrolled, both under the current consent text,
// with their templates opened. Only matching ever reads descriptors.
const matchableStudents = async (classId, key) => {
    const members = await classMemberModel.find({ class: classId, ...OPTED_IN }).select('student').lean();
    if (!members.length) return [];
    const templates = await faceTemplateModel
        .find(enrolmentFilter({ $in: members.map(({ student }) => student) }))
        .select('user +descriptors')
        .lean();
    return templates.map(({ user, descriptors }) => ({
        studentId: user,
        descriptors: descriptors.map((sealed) => openDescriptor(sealed, key)),
    }));
};

// POST /api/classes/teaching/:id/scans/match { faces: [{ face, descriptor }] }: which faces are which
// opted-in students. Faces that match nobody are dropped here and never stored. The token lets the scan
// upload store only these faces clear; with nobody matched there's no token.
export const matchClassFaces = async (req, res) => {
    const key = templateKey();
    if (!key) return notSetUp(res);
    if (!hit(`class-match:${req.faculty._id}`, MATCH_RATE).ok) {
        return fail(res, 429, 'Too many scans. Wait a minute and try again.');
    }
    const faces = photoFaces(req.body?.faces);
    if (!faces) return fail(res, 400, `Send between 1 and ${MAX_FACES} faces, each once.`);
    try {
        const found = await ownClass(req, req.params.id);
        if (!found) return fail(res, 404, NO_CLASS);
        const gap = scanGapRefusal(found.lastMoodAt);
        if (gap) return res.status(409).json(gap);
        const matches = matchFaces(faces, await matchableStudents(found._id, key));
        // No token: a scan with nobody matched can't be saved.
        if (!matches.length) return res.json({ success: true, matchToken: null, expiresAt: null, matches: [] });
        const expiresAt = new Date(Date.now() + MATCH_TOKEN_MINUTES * 60 * 1000);
        const { token } = await scanMatchModel.create({
            token: crypto.randomBytes(TOKEN_BYTES).toString('hex'),
            faculty: req.faculty._id,
            class: found._id,
            faceCount: faces.length,
            matches: matches.map(({ face, studentId }) => ({ face, student: studentId })),
            expiresAt,
        });
        const students = await userModel.find({ _id: { $in: matches.map(({ studentId }) => studentId) } })
            .select('name')
            .lean();
        const nameOf = new Map(students.map(({ _id, name }) => [String(_id), name]));
        res.json({
            success: true,
            matchToken: token,
            expiresAt,
            matches: matches.map(({ face, studentId }) => ({
                face,
                studentId: String(studentId),
                name: nameOf.get(String(studentId)) ?? '',
            })),
        });
    } catch (error) {
        faceError(res, 'Matching class faces failed', error);
    }
};
