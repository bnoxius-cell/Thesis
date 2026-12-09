import { describe, test, expect } from 'vitest';
import {
    RANGES, DEFAULT_RANGE, RULES, bucketsFor, seriesFor, compare, compareLoad, directionOf, progressReport,
} from '../utils/progress.js';

// Wednesday 2026-12-09, 10:00 in Manila.
const NOW = new Date('2026-12-09T02:00:00Z');
const at = (manilaTime) => new Date(`${manilaTime}+08:00`);
const checkIn = (value, manilaTime) => ({ value, at: at(manilaTime) });
const day = (value, iso) => ({ value, at: iso, day: iso });

describe('ranges', () => {
    test('30 days is the default', () => {
        expect(DEFAULT_RANGE).toBe('30d');
        expect(Object.keys(RANGES)).toEqual(['7d', '30d', 'all']);
    });

    test('7 days is one bucket per Manila day, ending today', () => {
        const { unit, buckets } = bucketsFor('7d', NOW);
        expect(unit).toBe('day');
        expect(buckets).toHaveLength(7);
        expect(buckets[0]).toEqual({ start: '2026-12-03', end: '2026-12-03' });
        expect(buckets.at(-1)).toEqual({ start: '2026-12-09', end: '2026-12-09' });
    });

    test('today is the Manila day, not the UTC one', () => {
        const lateUtc = new Date('2026-12-09T16:30:00Z');
        expect(bucketsFor('7d', lateUtc).buckets.at(-1).start).toBe('2026-12-10');
    });

    test('30 days is the Monday weeks that touch the last 30 days', () => {
        const { unit, buckets } = bucketsFor('30d', NOW);
        expect(unit).toBe('week');
        // The 30 days are Nov 10 (a Tuesday) to Dec 9, so the first week starts Monday Nov 9.
        expect(buckets.map(({ start }) => start)).toEqual(['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
        expect(buckets.at(-1).end).toBe('2026-12-13');
    });

    test('all time is weekly from the first data, up to 26 weeks', () => {
        const { unit, buckets } = bucketsFor('all', NOW, at('2026-10-14T09:00:00'));
        expect(unit).toBe('week');
        expect(buckets[0].start).toBe('2026-10-12');
        expect(buckets.at(-1).start).toBe('2026-12-07');

        // Exactly 26 weeks stays weekly.
        expect(bucketsFor('all', NOW, at('2026-06-15T09:00:00'))).toMatchObject({ unit: 'week', buckets: { length: 26 } });
    });

    test('all time past 26 weeks is by month', () => {
        const { unit, buckets } = bucketsFor('all', NOW, at('2026-05-13T09:00:00'));
        expect(unit).toBe('month');
        expect(buckets).toHaveLength(8);
        expect(buckets[0]).toEqual({ start: '2026-05-01', end: '2026-05-31' });
        expect(buckets[1]).toEqual({ start: '2026-06-01', end: '2026-06-30' });
        expect(buckets.at(-1)).toEqual({ start: '2026-12-01', end: '2026-12-31' });
    });

    test('all time with no data is just this week', () => {
        expect(bucketsFor('all', NOW, null).buckets).toEqual([{ start: '2026-12-07', end: '2026-12-13' }]);
    });
});

describe('seriesFor', () => {
    const buckets = [{ start: '2026-11-30', end: '2026-12-06' }, { start: '2026-12-07', end: '2026-12-13' }];

    test('takes the latest check-in, the average workload and the counts per bucket', () => {
        const [first, second] = seriesFor({
            pss: [{ value: 20, day: '2026-12-01' }, { value: 16, day: '2026-12-03' }],
            who: [{ value: 48, day: '2026-12-08' }],
            load: [day(60, '2026-12-01'), day(51, '2026-12-02'), day(40, '2026-12-08')],
            tasksDone: [{ day: '2026-12-02' }, { day: '2026-12-09' }, { day: '2026-12-09' }],
        }, buckets);

        expect(first).toEqual({ start: '2026-11-30', end: '2026-12-06', pss: 16, who: null, load: 56, loadDays: 2, tasksDone: 1, checkins: 2 });
        expect(second).toEqual({ start: '2026-12-07', end: '2026-12-13', pss: null, who: 48, load: 40, loadDays: 1, tasksDone: 2, checkins: 1 });
    });

    test('an empty bucket has nulls and zero counts', () => {
        expect(seriesFor({}, buckets)[0]).toEqual({ start: '2026-11-30', end: '2026-12-06', pss: null, who: null, load: null, loadDays: 0, tasksDone: 0, checkins: 0 });
    });
});

describe('compare: sparse cases', () => {
    test('nothing in range and nothing before is null', () => {
        expect(compare([], null, RULES.pss)).toBeNull();
    });

    test('nothing in range but one before gives the latest one', () => {
        expect(compare([], checkIn(18, '2026-10-01T09:00:00'), RULES.pss)).toEqual({ latestBefore: checkIn(18, '2026-10-01T09:00:00') });
    });

    test('one in range and nothing before is a starting point, with no direction', () => {
        expect(compare([checkIn(18, '2026-11-24T09:00:00')], null, RULES.pss)).toEqual({ only: checkIn(18, '2026-11-24T09:00:00') });
    });

    test('one in range and one before compares with the earlier one, flagged', () => {
        const result = compare([checkIn(14, '2026-12-01T09:00:00')], checkIn(20, '2026-10-20T09:00:00'), RULES.pss);
        expect(result).toEqual({
            before: { ...checkIn(20, '2026-10-20T09:00:00'), fromBeforeRange: true },
            after: checkIn(14, '2026-12-01T09:00:00'),
            change: -6,
            direction: 'better',
        });
    });

    test('two or more compares the first in range with the latest, ignoring anything before', () => {
        const points = [checkIn(22, '2026-11-10T09:00:00'), checkIn(30, '2026-11-20T09:00:00'), checkIn(17, '2026-12-08T09:00:00')];
        const result = compare(points, checkIn(5, '2026-10-01T09:00:00'), RULES.pss);
        expect(result.before).toEqual(checkIn(22, '2026-11-10T09:00:00'));
        expect(result.after).toEqual(checkIn(17, '2026-12-08T09:00:00'));
        expect(result).toMatchObject({ change: -5, direction: 'better' });
    });

    test('less than 7 days apart is too close to call, values still sent', () => {
        const result = compare([checkIn(25, '2026-12-01T09:00:00'), checkIn(12, '2026-12-04T09:00:00')], null, RULES.pss);
        expect(result).toMatchObject({ before: { value: 25 }, after: { value: 12 }, change: -13, direction: 'tooClose' });

        // Exactly 7 days is far enough.
        expect(compare([checkIn(25, '2026-12-01T09:00:00'), checkIn(12, '2026-12-08T09:00:00')], null, RULES.pss).direction).toBe('better');
    });

    test('a result from before the range less than 7 days back is too close too', () => {
        expect(compare([checkIn(10, '2026-12-03T09:00:00')], checkIn(20, '2026-11-30T09:00:00'), RULES.pss).direction).toBe('tooClose');
    });
});

describe('thresholds: a change of exactly the step counts', () => {
    const pair = (from, to) => [checkIn(from, '2026-11-01T09:00:00'), checkIn(to, '2026-12-01T09:00:00')];

    test('PSS-10: 3 points lower is better, 3 higher is worse, 2 is the same', () => {
        expect(compare(pair(20, 17), null, RULES.pss).direction).toBe('better');
        expect(compare(pair(20, 23), null, RULES.pss).direction).toBe('worse');
        expect(compare(pair(20, 18), null, RULES.pss).direction).toBe('same');
        expect(compare(pair(20, 22), null, RULES.pss).direction).toBe('same');
    });

    test('WHO-5: 10 points higher is better, 10 lower is worse, 8 is the same', () => {
        expect(compare(pair(50, 60), null, RULES.who).direction).toBe('better');
        expect(compare(pair(50, 40), null, RULES.who).direction).toBe('worse');
        expect(compare(pair(52, 60), null, RULES.who).direction).toBe('same');
    });

    test('workload: 10 points lower is better, 10 higher is worse, 9.9 is the same', () => {
        expect(directionOf(-10, RULES.load)).toBe('better');
        expect(directionOf(10, RULES.load)).toBe('worse');
        expect(directionOf(9.9, RULES.load)).toBe('same');
        expect(directionOf(0, RULES.load)).toBe('same');
    });
});

describe('compareLoad', () => {
    test('6 or more days compares the mean of the first 3 with the mean of the last 3', () => {
        const days = [day(70, '2026-12-01'), day(60, '2026-12-02'), day(65, '2026-12-03'), day(90, '2026-12-04'), day(50, '2026-12-05'), day(52, '2026-12-06'), day(48, '2026-12-07')];
        expect(compareLoad(days, null)).toEqual({
            before: { value: 65, averageOf: 3, at: '2026-12-01' },
            after: { value: 50, averageOf: 3, at: '2026-12-07' },
            change: -15,
            direction: 'better',
        });
    });

    test('2 to 5 days compares the first day with the last, even days apart', () => {
        expect(compareLoad([day(40, '2026-12-08'), day(55, '2026-12-09')], null)).toEqual({
            before: { value: 40, at: '2026-12-08' },
            after: { value: 55, at: '2026-12-09' },
            change: 15,
            direction: 'worse',
        });
    });

    test('one day uses the last snapshot before the range, or is a starting point', () => {
        expect(compareLoad([day(40, '2026-12-08')], day(60, '2026-11-01'))).toMatchObject({
            before: { value: 60, at: '2026-11-01', fromBeforeRange: true },
            direction: 'better',
        });
        expect(compareLoad([day(40, '2026-12-08')], null)).toEqual({ only: { value: 40, at: '2026-12-08' } });
        expect(compareLoad([], null)).toBeNull();
    });
});

describe('progressReport', () => {
    test('puts check-ins in their Manila day and week, and splits off what came before', () => {
        const report = progressReport({
            range: '30d',
            now: NOW,
            // Sunday 17:00 UTC is Monday Dec 7 in Manila.
            pss: [{ value: 24, at: new Date('2026-09-01T01:00:00Z') }, { value: 18, at: new Date('2026-12-06T17:00:00Z') }],
            who: [],
            load: [{ value: 50, day: '2026-11-25' }],
            tasksDone: [new Date('2026-12-08T03:00:00Z'), new Date('2026-10-01T03:00:00Z')],
        });

        expect(report).toMatchObject({ range: '30d', unit: 'week', rules: RULES });
        expect(report.buckets.at(-1)).toMatchObject({ start: '2026-12-07', pss: 18, tasksDone: 1, checkins: 1 });
        expect(report.buckets.at(-2)).toMatchObject({ start: '2026-11-30', pss: null, checkins: 0 });
        expect(report.compare.pss).toMatchObject({ before: { value: 24, fromBeforeRange: true }, after: { value: 18 }, direction: 'better' });
        expect(report.compare.who).toBeNull();
        expect(report.compare.load).toEqual({ only: { value: 50, at: '2026-11-25' } });
        expect(report.firstDataAt).toEqual(new Date('2026-09-01T01:00:00Z'));
    });

    test('with no data at all, every comparison is null', () => {
        const report = progressReport({ range: 'all', now: NOW });
        expect(report).toMatchObject({ unit: 'week', firstDataAt: null, compare: { pss: null, who: null, load: null } });
        expect(report.buckets).toHaveLength(1);
    });
});
