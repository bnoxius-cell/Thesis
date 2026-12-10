import { isId, refusal } from './httpErrors.js';

// The face check consent text the student agreed to. Bump it (and the client's copy) when that
// text changes; a consent sent for any other version is refused, so nobody agrees to text they
// weren't shown.
export const FACE_CONSENT_VERSION = '2026-12-09';

// The on-device models a reading can come from. Add an id when the app's engine changes, so old
// readings stay readable and comparable.
export const FACE_MODEL_VERSIONS = Object.freeze(['face-api-v1']);

export const READING_RANGES = Object.freeze({
    tension: { min: 0, max: 100, whole: true },
    blinkPerMin: { min: 0, max: 80 },
    quality: { min: 0, max: 1 },
});

export const CHECKIN_KINDS = Object.freeze(['pss', 'who']);

export const DAILY_READING_LIMIT = 10;

export const UNKNOWN_CHECKIN = "We couldn't find that check-in.";

const READING_FIELDS = new Set([...Object.keys(READING_RANGES), 'modelVersion', 'checkIn']);
const CHECKIN_FIELDS = ['kind', 'id'];

export const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

// A finite number inside a READING_RANGES-style range ({ min, max, whole }).
export const inRange = (value, { min, max, whole }) => (
    typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max && (!whole || Number.isInteger(value))
);

// The optional link to the check-in the reading followed: null, or exactly { kind, id }.
const checkInLinkFrom = (value) => {
    if (value === undefined || value === null) return { checkIn: null };
    const keys = isPlainObject(value) ? Object.keys(value) : [];
    const exact = keys.length === CHECKIN_FIELDS.length && CHECKIN_FIELDS.every((field) => keys.includes(field));
    if (!exact || !CHECKIN_KINDS.includes(value.kind) || !isId(value.id)) return refusal(UNKNOWN_CHECKIN);
    return { checkIn: { kind: value.kind, id: value.id } };
};

// The reading to save, built only from known fields. Anything else in the body (a picture,
// landmarks, per-frame scores) is refused rather than dropped, so a client can't send more than
// numbers without noticing.
export const readingFrom = (body) => {
    if (!isPlainObject(body) || Object.keys(body).some((key) => !READING_FIELDS.has(key))) {
        return refusal('Only the reading itself can be saved.');
    }
    const outOfRange = Object.entries(READING_RANGES).some(([field, range]) => !inRange(body[field], range));
    if (outOfRange) return refusal("That reading doesn't look right, so it wasn't saved.");
    if (!FACE_MODEL_VERSIONS.includes(body.modelVersion)) return refusal('Update the app, then try the face check again.');

    const link = checkInLinkFrom(body.checkIn);
    if (link.error) return link;
    const { tension, blinkPerMin, quality, modelVersion } = body;
    return { reading: { tension, blinkPerMin, quality, modelVersion, checkIn: link.checkIn } };
};
