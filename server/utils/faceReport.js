import { USUAL_BAND, compareToUsualInClass, median } from './classScan.js';

// The personal face check report (plan 44, section 2.4): the student's own readings of the last 30 days
// in numbers and plain trend words, frozen into a snapshot when they send it to a teacher. Pure, no
// database. Estimates from facial expression, never a stress level or a diagnosis.

export const REPORT_DAYS = 30;
// Readings the trend needs before it says anything.
export const READINGS_FOR_TREND = 3;
// Readings each comparison is built from: the same usual as the face check's result screen (the median of
// the last 5 readings before it, once there are 3).
export const USUAL_LOOKBACK = 5;

export const TRENDS = Object.freeze(['steady', 'more-tense', 'more-relaxed', 'not-enough']);
export const COMPARISONS = Object.freeze(['usual', 'more-tense', 'more-relaxed', 'learning']);

const DAY_MS = 24 * 60 * 60 * 1000;

const roundTo = (value, places) => Math.round(value * 10 ** places) / 10 ** places;
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

// The older half of the window against the newer half (`tensions` newest first): moved by more than the
// usual band either way, or steady.
const trendOf = (tensions) => {
    if (tensions.length < READINGS_FOR_TREND) return 'not-enough';
    const half = Math.floor(tensions.length / 2);
    const change = median(tensions.slice(0, half)) - median(tensions.slice(-half));
    if (change > USUAL_BAND) return 'more-tense';
    if (change < -USUAL_BAND) return 'more-relaxed';
    return 'steady';
};

// readings  the student's readings ({ tension, blinkPerMin, createdAt }), newest first. Readings from before
//           the window may be included: they only feed the first comparisons.
// now       the report's end
// checkIns  null, or { pss: { score, at } | null, who: { score, at } | null }
export const buildFaceReport = (readings, { now, checkIns = null }) => {
    const from = new Date(now.getTime() - REPORT_DAYS * DAY_MS);
    const inWindow = readings
        .map((reading, index) => ({ reading, index }))
        .filter(({ reading }) => reading.createdAt >= from && reading.createdAt <= now);
    const rows = inWindow.map(({ reading, index }) => {
        const earlier = readings.slice(index + 1, index + 1 + USUAL_LOOKBACK).map(({ tension }) => tension);
        return {
            at: reading.createdAt,
            tension: reading.tension,
            comparison: compareToUsualInClass(reading.tension, earlier)?.kind ?? 'learning',
        };
    });
    const tensions = rows.map(({ tension }) => tension);
    const blinks = inWindow.map(({ reading }) => reading.blinkPerMin);
    return {
        from,
        to: now,
        readings: rows,
        count: rows.length,
        latest: rows[0] ? { at: rows[0].at, tension: rows[0].tension } : null,
        median: rows.length ? Math.round(median(tensions)) : null,
        blinkAverage: blinks.length ? roundTo(mean(blinks), 1) : null,
        trend: trendOf(tensions),
        checkIns,
    };
};
