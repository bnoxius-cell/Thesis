import { distance } from './faceTemplates.js';

// Class face scans (plan 44, sections 2 and 3). Pure rules, no database.

// The consent text a student agreed to, for enrolling and for each class's opt-in. Bump it (and the
// client's copy) when that text changes: matching then skips everyone until they agree again.
export const CLASS_SCAN_CONSENT_VERSION = '2026-12-10';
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
