import { isPlainObject } from './faceCheck.js';
import { refusal } from './httpErrors.js';

// Anonymous class mood (plan 45, sections 2.3 and 3). Pure rules, no database.

// The "tell the class first" wording a teacher confirms before each photo. Bump it (and the client's
// copy) when that text changes.
export const MOOD_NOTICE_VERSION = '2026-12-11.2';
// The fewest readable faces a reading is kept for (owner, 2026-12-11). With very few faces the totals can
// point to one person.
export const MIN_READ_FACES = 1;
export const MAX_MOOD_FACES = 100;
// The plain class photo kept with a reading for PHOTO_DAYS (plan 46).
export const MAX_MOOD_PHOTO_BYTES = 1024 * 1024;
export const MAX_MOOD_PHOTO_SIDE = 1600;
export const MOOD_BANDS = Object.freeze(['relaxed', 'neutral', 'tense', 'unsure']);
// A class scan and a class mood of one class this close together could be subtracted from each other,
// which would expose the students who said no to scans.
export const MODE_GAP_HOURS = 12;
export const ENGINE_VERSION_PATTERN = /^[a-z0-9.-]{1,40}$/i;

// "Couldn't tell" faces don't count as read.
export const readableCount = ({ relaxed, neutral, tense }) => relaxed + neutral + tense;

export const totalCount = (counts) => MOOD_BANDS.reduce((sum, band) => sum + counts[band], 0);

const BAD_COUNTS = "The totals don't look right, so nothing was saved.";

// The totals the teacher's device sent: { counts } or a refusal. Anything extra is refused, not dropped.
export const moodCountsFrom = (value) => {
    if (!isPlainObject(value) || Object.keys(value).length !== MOOD_BANDS.length) return refusal(BAD_COUNTS);
    if (!MOOD_BANDS.every((band) => Number.isSafeInteger(value[band]) && value[band] >= 0)) return refusal(BAD_COUNTS);
    if (totalCount(value) > MAX_MOOD_FACES) return refusal(BAD_COUNTS);
    if (readableCount(value) < MIN_READ_FACES) return refusal('No face could be read well enough to keep a result.');
    return { counts: value };
};

// When the gap after `lastAt` ends, or null when it's over (or there was nothing).
export const gapUntil = (lastAt, now = new Date()) => {
    if (!lastAt) return null;
    const until = new Date(lastAt.getTime() + MODE_GAP_HOURS * 60 * 60 * 1000);
    return until > now ? until : null;
};

const gapTime = new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila',
});

const modeGap = (lastAt, had, next) => {
    const availableAt = gapUntil(lastAt);
    if (!availableAt) return null;
    return {
        success: false,
        code: 'mode_gap',
        availableAt,
        message: `This class had a ${had} in the last ${MODE_GAP_HOURS} hours. ${next} after ${gapTime.format(availableAt)}.`,
    };
};

// The 409 body while a recent class scan blocks a class mood or a class session (plan 47), and the other
// way round; else null.
export const moodGapRefusal = (lastScanAt) => modeGap(lastScanAt, 'class scan', 'Take a class mood');
export const sessionGapRefusal = (lastScanAt) => modeGap(lastScanAt, 'class scan', 'Record a class session');
export const scanGapRefusal = (lastMoodAt) => modeGap(lastMoodAt, 'class mood', 'Scan the class');
