import { isPlainObject } from './faceCheck.js';
import { refusal } from './httpErrors.js';
import { MAX_MOOD_FACES, readableCount, totalCount } from './classMood.js';

// Class sessions (plan 47, sections 2.2 and 2.4). Pure rules, no database. While a teacher records, her
// device reads the faces in view every few seconds and sends only the counts of each reading (a sample).

// The "my class knows" wording a teacher confirms before each recording. Bump it (and the client's copy)
// when that text changes.
export const SESSION_NOTICE_VERSION = '2026-12-11.1';
export const SESSION_NOTE_MAX = 200;
export const MIN_SAMPLE_GAP_SECONDS = 5;
export const MAX_SESSION_MINUTES = 180;
export const MAX_SAMPLES = 2160;
// The most samples one request may carry.
export const MAX_BATCH = 40;
// A session with no sample for this long was left behind (a closed tab, a dead battery) and is ended.
export const STALE_MINUTES = 30;
// How often a teacher can set a session to take a photo, and the most photos it keeps (plan 51).
export const PHOTO_INTERVALS = Object.freeze([30, 60, 120, 300, 600]);
export const MAX_PHOTOS = 3;
// How far a sample's time may run ahead of the server's own clock since the start.
export const CLOCK_SLACK_SECONDS = 10;
// Where the video is: on the recording device, never made, deleted by the teacher, or cleared by the browser.
export const VIDEO_STATES = Object.freeze(['onDevice', 'none', 'deleted', 'missing']);
// A coarse label like "Chrome on Windows", so another device can say where the video is.
export const DEVICE_PATTERN = /^[A-Za-z0-9 .()-]{1,40}$/;
// `t` is whole seconds of recorded time; the rest are face counts. "Smiling" overlaps the other bands.
export const SAMPLE_KEYS = Object.freeze(['t', 'relaxed', 'neutral', 'tense', 'unsure', 'smiling']);
const TOTAL_KEYS = SAMPLE_KEYS.filter((key) => key !== 't');

const MAX_SECONDS = MAX_SESSION_MINUTES * 60;
const BAD_SAMPLES = "The readings don't look right, so they weren't saved.";

// One sample the teacher's device sent: { sample } or a refusal. Anything extra is refused, not dropped.
export const sampleFrom = (value) => {
    if (!isPlainObject(value) || Object.keys(value).length !== SAMPLE_KEYS.length) return refusal(BAD_SAMPLES);
    if (!SAMPLE_KEYS.every((key) => Number.isSafeInteger(value[key]) && value[key] >= 0)) return refusal(BAD_SAMPLES);
    if (totalCount(value) > MAX_MOOD_FACES || value.smiling > readableCount(value) || value.t > MAX_SECONDS) {
        return refusal(BAD_SAMPLES);
    }
    return { sample: Object.fromEntries(SAMPLE_KEYS.map((key) => [key, value[key]])) };
};

// A batch of samples: { samples } with only those after `lastT` (the last one stored; null before the
// first), or a refusal. Times rise by at least MIN_SAMPLE_GAP_SECONDS, also from `lastT`, and never run
// ahead of `elapsedSeconds`, the server's own time since the start. A batch sent again answers no samples.
export const samplesFrom = (list, { lastT, elapsedSeconds }) => {
    if (!Array.isArray(list) || !list.length || list.length > MAX_BATCH) return refusal(BAD_SAMPLES);
    const checked = [];
    for (const value of list) {
        const { sample, error } = sampleFrom(value);
        if (error) return refusal(error);
        checked.push(sample);
    }
    const spaced = (before, after) => after - before >= MIN_SAMPLE_GAP_SECONDS;
    if (!checked.every(({ t }, i) => i === 0 || spaced(checked[i - 1].t, t))) return refusal(BAD_SAMPLES);
    if (checked.at(-1).t > elapsedSeconds + CLOCK_SLACK_SECONDS) return refusal(BAD_SAMPLES);
    const samples = checked.filter(({ t }) => lastT === null || t > lastT);
    if (samples.length && lastT !== null && !spaced(lastT, samples[0].t)) return refusal(BAD_SAMPLES);
    return { samples };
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
