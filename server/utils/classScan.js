import { distance } from './faceTemplates.js';
import { inRange, isPlainObject } from './faceCheck.js';
import { refusal } from './httpErrors.js';

// Class face scans (plan 44, sections 2, 3 and 5). Pure rules, no database.

// The consent text a student agreed to, for enrolling and for each class's opt-in. Bump it (and the
// client's copy) when that text changes: matching then skips everyone until they agree again.
export const CLASS_SCAN_CONSENT_VERSION = '2026-12-10b';
// Strict on purpose (face-api's usual cut-off is 0.6): a wrong match shows a stranger clear under a name.
export const MATCH_DISTANCE = 0.45;
// The best student must be at least this much closer than the next one, or the face stays unmatched.
export const MATCH_MARGIN = 0.08;
export const MAX_FACES = 80;
export const ENROL_DESCRIPTORS = 3;
// Three frames of a live face always differ a little; a held-up photo barely does.
export const MIN_ENROL_SPREAD = 0.02;

const pairs = (list) => list.flatMap((a, index) => list.slice(index + 1).map((b) => [a, b]));

// Why the enrolment frames can't be used, or null when they can: they must come from one face that moved.
export const enrolmentProblem = (descriptors) => {
    const distances = pairs(descriptors).map(([a, b]) => distance(a, b));
    if (Math.max(...distances) < MIN_ENROL_SPREAD) {
        return 'Those pictures are all the same. Move your head a little between them and try again.';
    }
    if (Math.max(...distances) >= MATCH_DISTANCE) {
        return "Those pictures don't look like one face. Keep only your face in view and try again.";
    }
    return null;
};

// A face's closest student and how much closer they are than the next one.
const bestFor = (face, students) => {
    const ranked = students
        .map(({ studentId, descriptors }) => ({
            studentId,
            distance: Math.min(...descriptors.map((descriptor) => distance(face.descriptor, descriptor))),
        }))
        .sort((a, b) => a.distance - b.distance);
    const [best, next] = ranked;
    if (!best) return null;
    return { face: face.face, ...best, lead: (next?.distance ?? Infinity) - best.distance };
};

// faces [{ face, descriptor }], students [{ studentId, descriptors: [...] }] (only students who may be
// matched). Each face can only go to its closest student, and only when that student is near enough and
// clearly closer than the next; then the nearest pairs are taken first, one student per face and one
// face per student. Face indexes must be distinct. Answers [{ face, studentId, distance }].
export const matchFaces = (faces, students) => {
    const candidates = faces
        .map((face) => bestFor(face, students))
        .filter((pair) => pair && pair.distance < MATCH_DISTANCE && pair.lead >= MATCH_MARGIN)
        .sort((a, b) => a.distance - b.distance);
    const taken = new Set();
    const matches = [];
    for (const { face, studentId, distance: gap } of candidates) {
        if (taken.has(String(studentId))) continue;
        taken.add(String(studentId));
        matches.push({ face, studentId, distance: gap });
    }
    return matches;
};

// Saved scans (batch C3). The review photo is kept this long, then deleted by utils/classScanJob.js.
export const PHOTO_DAYS = 30;

// What the teacher's device reads for each matched face. faceWidth is in pixels of the original photo,
// yaw is the head turn in degrees (from landmarks), luma the face's mean brightness.
export const RESULT_RANGES = Object.freeze({
    tension: { min: 0, max: 100, whole: true },
    faceWidth: { min: 1, max: 10000 },
    detectScore: { min: 0, max: 1 },
    yaw: { min: -90, max: 90 },
    luma: { min: 0, max: 255 },
    topExpressionProbability: { min: 0, max: 1 },
});
const RESULT_FIELDS = new Set(['face', ...Object.keys(RESULT_RANGES)]);

// "Couldn't tell" when any of these holds, checked in this order; the first one is the reason given.
export const MIN_READ_PX = 96;
export const MIN_DETECT = 0.6;
export const MAX_YAW = 30;
export const MIN_LUMA = 40;
export const MIN_TOP_EXPRESSION = 0.4;
const UNSURE_CHECKS = [
    ['small_face', ({ faceWidth }) => faceWidth < MIN_READ_PX],
    ['low_score', ({ detectScore }) => detectScore < MIN_DETECT],
    ['turned', ({ yaw }) => Math.abs(yaw) > MAX_YAW],
    ['dark', ({ luma }) => luma < MIN_LUMA],
    ['unclear', ({ topExpressionProbability }) => topExpressionProbability < MIN_TOP_EXPRESSION],
];
export const UNSURE_REASONS = Object.freeze(UNSURE_CHECKS.map(([reason]) => reason));

// Band edges on the tension scale: relaxed below 20, neutral 20 to 44, tense from 45.
export const RELAXED_BELOW = 20;
export const TENSE_FROM = 45;
export const SCAN_BANDS = Object.freeze(['relaxed', 'neutral', 'tense', 'unsure']);

const bandOfTension = (tension) => {
    if (tension < RELAXED_BELOW) return 'relaxed';
    return tension < TENSE_FROM ? 'neutral' : 'tense';
};

// The band for one face's numbers: { band, unsureReason, tension }. An unsure face keeps no tension, so
// nothing can show or compare a number the photo couldn't support.
export const bandFor = (result) => {
    const unsure = UNSURE_CHECKS.find(([, applies]) => applies(result));
    if (unsure) return { band: 'unsure', unsureReason: unsure[0], tension: null };
    return { band: bandOfTension(result.tension), unsureReason: null, tension: result.tension };
};

// The same usual as the personal face check (client faceSignal.js USUAL_BAND and READINGS_FOR_USUAL; a
// test keeps them equal), taken from the student's own readable scans in one class.
export const USUAL_BAND = 10;
export const SCANS_FOR_USUAL = 3;
export const USUAL_SCANS = 5;

export const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

// This tension against the median of the student's last USUAL_SCANS readable ones before it (`earlier`,
// newest first; nulls are skipped). Null until there are SCANS_FOR_USUAL of them or when this one is
// unsure, else { kind: 'usual' | 'more-tense' | 'more-relaxed', usual, difference }.
export const compareToUsualInClass = (tension, earlier) => {
    const recent = earlier.filter(Number.isFinite).slice(0, USUAL_SCANS);
    if (!Number.isFinite(tension) || recent.length < SCANS_FOR_USUAL) return null;
    const usual = median(recent);
    const difference = tension - usual;
    let kind = 'usual';
    if (difference > USUAL_BAND) kind = 'more-tense';
    else if (difference < -USUAL_BAND) kind = 'more-relaxed';
    return { kind, usual, difference };
};

const RESULTS_MISMATCH = "The scan doesn't match the faces that were matched. Scan the class again.";

// The per-face numbers a scan upload sent, checked against the match token's faces ([{ face, student }]):
// exactly one result for every matched face, only known fields, every number in range. Answers
// { results: [{ face, student, ...numbers }] } or a refusal. Anything extra is refused, not dropped.
export const scanResultsFrom = (list, matches) => {
    if (!Array.isArray(list) || list.length !== matches.length) return refusal(RESULTS_MISMATCH);
    const studentOf = new Map(matches.map(({ face, student }) => [face, student]));
    const seen = new Set();
    const results = [];
    for (const item of list) {
        if (!isPlainObject(item) || Object.keys(item).some((key) => !RESULT_FIELDS.has(key))) return refusal(RESULTS_MISMATCH);
        if (!studentOf.has(item.face) || seen.has(item.face)) return refusal(RESULTS_MISMATCH);
        seen.add(item.face);
        if (Object.entries(RESULT_RANGES).some(([field, range]) => !inRange(item[field], range))) {
            return refusal("Some of the scan's numbers don't look right, so it wasn't saved.");
        }
        results.push({ ...item, student: studentOf.get(item.face) });
    }
    return { results };
};
