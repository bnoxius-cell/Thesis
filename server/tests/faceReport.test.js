import { describe, test, expect } from 'vitest';
import { REPORT_DAYS, buildFaceReport } from '../utils/faceReport.js';

const NOW = new Date('2026-12-10T12:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days) => new Date(NOW.getTime() - days * DAY_MS);

// Readings newest first, one a day: tensions[0] is today's.
const readingsOf = (tensions, { blinkPerMin = 15, startDaysAgo = 0 } = {}) => tensions.map((tension, index) => ({
    tension, blinkPerMin, createdAt: daysAgo(startDaysAgo + index),
}));

describe('buildFaceReport', () => {
    test('no readings: an empty report that says there is not enough to tell', () => {
        const report = buildFaceReport([], { now: NOW });
        expect(report).toEqual({
            from: daysAgo(REPORT_DAYS),
            to: NOW,
            readings: [],
            count: 0,
            latest: null,
            median: null,
            blinkAverage: null,
            trend: 'not-enough',
            checkIns: null,
        });
    });

    test('only the last 30 days count; older readings only feed the comparisons', () => {
        const recent = readingsOf([30, 33]);
        const old = readingsOf([20, 22, 24], { startDaysAgo: REPORT_DAYS + 1 });
        const report = buildFaceReport([...recent, ...old], { now: NOW });
        expect(report.count).toBe(2);
        expect(report.readings.map(({ tension }) => tension)).toEqual([30, 33]);
        // 30 against the median of 33, 20, 22, 24 (23) is within 10; 33 against 20, 22, 24 (22) is 11 more.
        expect(report.readings.map(({ comparison }) => comparison)).toEqual(['usual', 'more-tense']);
    });

    test('a reading from exactly 30 days ago is in, one a minute older is out', () => {
        const edge = [{ tension: 10, blinkPerMin: 10, createdAt: daysAgo(REPORT_DAYS) }];
        expect(buildFaceReport(edge, { now: NOW }).count).toBe(1);
        const older = [{ tension: 10, blinkPerMin: 10, createdAt: new Date(daysAgo(REPORT_DAYS).getTime() - 60 * 1000) }];
        expect(buildFaceReport(older, { now: NOW }).count).toBe(0);
    });

    test('comparisons learn until 3 earlier readings and use at most the last 5', () => {
        const report = buildFaceReport(readingsOf([80, 20, 20, 20, 20, 20, 90, 90]), { now: NOW });
        const kinds = report.readings.map(({ comparison }) => comparison);
        // The newest compares with the 5 before it (all 20), not the two 90s further back.
        expect(kinds[0]).toBe('more-tense');
        // The three oldest have fewer than 3 readings before them.
        expect(kinds.slice(-3)).toEqual(['learning', 'learning', 'learning']);
    });

    test('latest, median (rounded) and the blink average', () => {
        const readings = [
            { tension: 41, blinkPerMin: 12, createdAt: daysAgo(0) },
            { tension: 30, blinkPerMin: 15, createdAt: daysAgo(1) },
            { tension: 20, blinkPerMin: 16, createdAt: daysAgo(2) },
            { tension: 10, blinkPerMin: 17.5, createdAt: daysAgo(3) },
        ];
        const report = buildFaceReport(readings, { now: NOW });
        expect(report.latest).toEqual({ at: daysAgo(0), tension: 41 });
        expect(report.median).toBe(25);
        expect(report.blinkAverage).toBe(15.1);
    });

    test.each([
        ['more tense lately', [60, 60, 20, 20], 'more-tense'],
        ['more relaxed lately', [20, 20, 60, 60], 'more-relaxed'],
        ['steady within the usual band', [30, 30, 20, 20], 'steady'],
        ['not enough with two readings', [90, 10], 'not-enough'],
    ])('trend: %s', (_, tensions, trend) => {
        expect(buildFaceReport(readingsOf(tensions), { now: NOW }).trend).toBe(trend);
    });

    test('check-ins are passed through as given', () => {
        const checkIns = { pss: { score: 20, at: daysAgo(3) }, who: null };
        expect(buildFaceReport([], { now: NOW, checkIns }).checkIns).toBe(checkIns);
    });
});
