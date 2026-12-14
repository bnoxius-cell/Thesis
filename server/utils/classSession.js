import { isPlainObject } from './faceCheck.js';
import { refusal } from './httpErrors.js';
import { MAX_MOOD_FACES, MIN_READ_FACES, readableCount, totalCount } from './classMood.js';

// Class sessions (plan 47, changed by plan 51). Pure rules, no database. While the camera is on, the
// teacher's device takes a photo every interval, reads the faces in it and sends the counts (a sample)
// with the photo.

// The "my class knows" wording a teacher confirms before each session. Bump it (and the client's copy)
// when that text changes.
export const SESSION_NOTICE_VERSION = '2026-12-11.1';
export const SESSION_NOTE_MAX = 200;
export const MAX_SESSION_MINUTES = 180;
// A session still live this long after its start was left behind (a closed tab, a dead battery) and is
// ended. Gaps between photos say nothing: the camera stays on after the last one, until Stop.
export const STALE_MINUTES = MAX_SESSION_MINUTES + 10;
// How often a teacher can set a session to take a photo, and the most photos it keeps (plan 51).
export const PHOTO_INTERVALS = Object.freeze([30, 60, 120, 300, 600]);
export const MAX_PHOTOS = 3;
// How far a sample's time may run ahead of the server's own clock since the start.
export const CLOCK_SLACK_SECONDS = 10;
// How much sooner than the interval the next photo may arrive (the device's clock drifts).
export const INTERVAL_SLACK_SECONDS = 5;
// `t` is whole seconds since the camera opened; the rest are face counts. "Smiling" overlaps the other bands.
export const SAMPLE_KEYS = Object.freeze(['t', 'relaxed', 'neutral', 'tense', 'unsure', 'smiling']);
const TOTAL_KEYS = SAMPLE_KEYS.filter((key) => key !== 't');

const MAX_SECONDS = MAX_SESSION_MINUTES * 60;
const BAD_SAMPLES = "The readings don't look right, so they weren't saved.";
const NO_FACE = "No face could be read in this photo, so it wasn't kept.";

// One sample the teacher's device sent: { sample } or a refusal. Anything extra is refused, not dropped.
export const sampleFrom = (value) => {
    if (!isPlainObject(value) || Object.keys(value).length !== SAMPLE_KEYS.length) return refusal(BAD_SAMPLES);
    if (!SAMPLE_KEYS.every((key) => Number.isSafeInteger(value[key]) && value[key] >= 0)) return refusal(BAD_SAMPLES);
    if (totalCount(value) > MAX_MOOD_FACES || value.smiling > readableCount(value) || value.t > MAX_SECONDS) {
        return refusal(BAD_SAMPLES);
    }
    if (readableCount(value) < MIN_READ_FACES) return refusal(NO_FACE);
    return { sample: Object.fromEntries(SAMPLE_KEYS.map((key) => [key, value[key]])) };
};

// The sample sent with one photo: { sample }, { repeat: true } when it is no later than `lastT` (the last
// one stored; null before the first), so it was sent again, or a refusal. It comes at least an interval
// (less INTERVAL_SLACK_SECONDS) after `lastT` and never ahead of `elapsedSeconds`, the server's own time
// since the start.
export const photoSampleFrom = (value, { lastT, elapsedSeconds, intervalSeconds }) => {
    const { sample, error } = sampleFrom(value);
    if (error) return refusal(error);
    if (lastT !== null && sample.t <= lastT) return { repeat: true };
    if (sample.t > elapsedSeconds + CLOCK_SLACK_SECONDS) return refusal(BAD_SAMPLES);
    if (lastT !== null && sample.t - lastT < intervalSeconds - INTERVAL_SLACK_SECONDS) return refusal(BAD_SAMPLES);
    return { sample };
};

// What the samples add up to, without their times.
export const totalsOf = (samples) => Object.fromEntries(
    TOTAL_KEYS.map((key) => [key, samples.reduce((sum, sample) => sum + sample[key], 0)]),
);

// When a session stopped at `now` ended: never later than the longest session allows.
export const endOf = (startedAt, now = new Date()) => new Date(Math.min(
    now.getTime(),
    startedAt.getTime() + (MAX_SECONDS + CLOCK_SLACK_SECONDS) * 1000,
));
