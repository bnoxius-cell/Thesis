import { describe, test, expect } from 'vitest';
import {
    CAPTION, MEASURES, chartPoints, emptyChartText, footnote, hasNoData, mondaySummary, soFarNote, summaryRow, weekRows,
} from '@/features/progress/progressWords.js';

const [pss, who, load] = MEASURES;
const TODAY = '2026-12-07'; // a Monday
const context = { range: '30d', today: TODAY };
// Noon UTC, so the calendar day is the same wherever the tests run.
const at = (day) => `${day}T12:00:00.000Z`;
const checkin = (value, day, extra = {}) => ({ value, at: at(day), ...extra });
const change = (before, after, direction) => ({ before, after, change: after.value - before.value, direction });
const reading = (value, day) => ({ value, at: day });

const bucket = (start, values = {}) => ({
    start, end: start, pss: null, who: null, load: null, loadDays: 0, tasksDone: 0, checkins: 0, ...values,
});
const RULES = {
    pss: { better: 'lower', step: 3, max: 40 },
    who: { better: 'higher', step: 10, max: 100 },
    load: { better: 'lower', step: 10, max: 100 },
};

describe('summaryRow, the sparse states', () => {
    test('nothing at all', () => {
        expect(summaryRow(pss, null, context)).toMatchObject({ value: 'No check-ins yet', status: 'Not started', chip: null });
        expect(summaryRow(load, null, context)).toMatchObject({ value: 'No workload yet', status: 'Not started' });
    });

    test('nothing in the range, but something before it', () => {
        const row = summaryRow(who, { latestBefore: checkin(64, '2026-11-24') }, { ...context, range: '7d' });
        expect(row).toMatchObject({
            value: 'No check-in in these 7 days', note: 'Last one: 64 on Nov 24', status: 'Nothing to compare', chip: null,
        });
    });

    test('one check-in and nothing earlier is a starting point with no direction', () => {
        const row = summaryRow(pss, { only: checkin(16, '2026-11-24') }, context);
        expect(row).toMatchObject({ value: '16, first check-in', note: 'Starting point set on Nov 24', status: 'First reading', chip: null });
    });

    test('one in range and one earlier says it is from before the range', () => {
        const comparison = change(checkin(21, '2026-10-12', { fromBeforeRange: true }), checkin(16, '2026-12-01'), 'better');
        expect(summaryRow(pss, comparison, context)).toMatchObject({
            value: '21 to 16', note: 'From Oct 12, before this range', chip: { tone: 'good', label: 'Better' },
        });
    });

    test('two check-ins too close together show both values and no verdict', () => {
        const comparison = change(checkin(19, '2026-12-01'), checkin(16, '2026-12-04'), 'tooClose');
        expect(summaryRow(pss, comparison, context)).toMatchObject({
            value: '19 to 16', note: 'Only 3 days apart', status: 'Too soon to say', chip: null,
        });
        const sameDay = change(checkin(19, '2026-12-04'), checkin(16, '2026-12-04'), 'tooClose');
        expect(summaryRow(pss, sameDay, context).note).toBe('Taken the same day');
    });

    test('the verdict chip: worse is amber, and workload has its own words', () => {
        const worse = change(checkin(60, '2026-11-10'), checkin(40, '2026-12-07'), 'worse');
        expect(summaryRow(who, worse, context).chip).toEqual({ tone: 'watch', label: 'Worse' });
        const same = change(checkin(60, '2026-11-10'), checkin(64, '2026-12-07'), 'same');
        expect(summaryRow(who, same, context).chip).toEqual({ tone: 'neutral', label: 'About the same' });
        const lighter = change(reading(75, '2026-11-10'), reading(20, TODAY), 'better');
        expect(summaryRow(load, lighter, context).chip).toEqual({ tone: 'good', label: 'Lighter' });
        const heavier = change(reading(20, '2026-11-10'), reading(75, TODAY), 'worse');
        expect(summaryRow(load, heavier, context).chip).toEqual({ tone: 'watch', label: 'Heavier' });
    });

    test('workload is put in band words that suit the range', () => {
        const down = change(reading(75, '2026-12-04'), reading(20, TODAY), 'better');
        expect(summaryRow(load, down, context).value).toBe('Full week to light week');
        expect(summaryRow(load, down, { ...context, range: '7d' }).value).toBe('Full Friday to light today');
        expect(summaryRow(load, down, { ...context, range: 'all' }).value).toBe('Full to light');
        const flat = change(reading(65, '2026-11-10'), reading(70.4, TODAY), 'same');
        expect(summaryRow(load, flat, context).value).toBe('Full week then and now');
        expect(summaryRow(load, { only: reading(20, TODAY) }, context).value).toBe('Light week');
    });
});

describe('footnote', () => {
    const both = change(checkin(21, '2026-11-10'), checkin(16, '2026-12-05'), 'better');

    test('says what the comparison rests on', () => {
        const loads = change(reading(75, '2026-11-10'), reading(20, TODAY), 'better');
        expect(footnote({ pss: both, who: null, load: loads }, TODAY))
            .toBe('Based on your check-ins on Nov 10 and Dec 5. Workload compares Nov 10 with today.');
    });

    test('explains each sparse case', () => {
        expect(footnote({ pss: null, who: null, load: { only: reading(20, TODAY) } }, TODAY)).toMatch(/before any check-in/);
        expect(footnote({ pss: { only: checkin(16, '2026-12-05') }, who: null, load: null }, TODAY)).toMatch(/starting point/);
        expect(footnote({ pss: { ...both, direction: 'tooClose' }, who: null, load: null }, TODAY)).toMatch(/too soon/);
        expect(footnote({ pss: null, who: null, load: null }, TODAY)).toBeNull();
        expect(footnote({ pss: { latestBefore: checkin(16, '2026-10-05') }, who: null, load: null }, TODAY)).toBeNull();
    });

    test('the caption never calls it a diagnosis', () => {
        expect(CAPTION).toMatch(/can't prove the app caused the change/);
        expect(CAPTION).toMatch(/not a diagnosis/);
    });
});

describe('charts and week list', () => {
    const data = {
        range: '30d',
        unit: 'week',
        compare: { pss: null, who: { latestBefore: checkin(60, '2026-10-01') }, load: null },
        buckets: [bucket('2026-11-30', { load: 75, tasksDone: 5, pss: 20, who: 60 }), bucket('2026-12-07', { load: 20 })],
    };

    test('the newest point is the one still counting', () => {
        const points = chartPoints(data.buckets, load, 'week');
        expect(points.map((p) => p.label)).toEqual(['Nov 30', 'Now']);
        expect(points[0]).toMatchObject({ title: 'Week of Nov 30', value: 75, details: [{ label: 'Reading', value: 'Full week' }] });
        expect(chartPoints([bucket('2026-12-07')], load, 'day')[0].label).toBe('Today');
        expect(chartPoints([bucket('2026-12-01')], pss, 'month')[0]).toMatchObject({ label: 'Dec', title: 'December 2026' });
    });

    test('an empty chart says why', () => {
        expect(emptyChartText(load, data)).toBeNull();
        const empty = { ...data, buckets: [bucket('2026-12-07')] };
        expect(emptyChartText(pss, empty)).toBe('No check-ins in this range. Check in to start this line.');
        expect(emptyChartText(who, empty)).toBe('No wellbeing check-in in the last 30 days.');
        expect(emptyChartText(load, empty)).toMatch(/No workload saved/);
    });

    test('so far is only mentioned when the newest workload is there', () => {
        expect(soFarNote(data)).toMatch(/this week so far/);
        expect(soFarNote({ ...data, unit: 'day' })).toMatch(/today so far/);
        expect(soFarNote({ ...data, buckets: [bucket('2026-12-07')] })).toBeNull();
    });

    test('week rows are newest first, in plain words', () => {
        const [current, last] = weekRows(data.buckets, 'week');
        expect(current).toMatchObject({
            title: 'Week of Dec 7', band: { label: 'Light week', tone: 'good' }, checkins: 'No check-in yet', tasks: 'No tasks done yet',
        });
        expect(last).toMatchObject({
            band: { label: 'Full week', tone: 'watch' }, checkins: 'Moderate stress · Doing okay', tasks: '5 tasks done',
        });
        expect(weekRows([bucket('2026-12-07', { tasksDone: 1 })], 'week')[0]).toMatchObject({ band: null, tasks: '1 task done so far' });
    });

    test('no data at all means no check-in and no workload ever', () => {
        expect(hasNoData({ compare: { pss: null, who: null, load: null } })).toBe(true);
        expect(hasNoData(data)).toBe(false);
    });
});

describe('mondaySummary', () => {
    const weeks = (earlier, lastWeek) => [bucket('2026-11-23', earlier), bucket('2026-11-30', lastWeek), bucket('2026-12-07')];
    const report = (buckets, compare = {}) => ({ buckets, rules: RULES, compare: { pss: null, who: null, load: null, ...compare } });

    test('stays quiet when there is nothing to say', () => {
        expect(mondaySummary(report(weeks({}, {})), TODAY)).toBeNull();
    });

    test('with no recent check-in it is not enough to compare', () => {
        const old = change(checkin(21, '2026-11-10'), checkin(16, '2026-11-18'), 'better');
        const summary = mondaySummary(report(weeks({ load: 75 }, { load: 20 }), { pss: old }), TODAY);
        expect(summary.hasCheckins).toBe(false);
    });

    test('compares last week with the week before, and each check-in with the one before it', () => {
        const stress = change(checkin(21, '2026-11-10'), checkin(16, '2026-12-02'), 'better');
        const wellbeing = change(checkin(58, '2026-11-24'), checkin(72, '2026-12-02'), 'better');
        const summary = mondaySummary(report(weeks({ load: 75 }, { load: 20 }), { pss: stress, who: wellbeing }), TODAY);
        expect(summary.hasCheckins).toBe(true);
        expect(summary.rows.map((row) => [row.key, row.value, row.note])).toEqual([
            ['load', 'Full week to light week', null],
            ['pss', '21 to 16', 'Since Nov 10'],
            ['who', '58 to 72', null],
        ]);
        expect(summary.rows[0].chip).toEqual({ tone: 'good', label: 'Lighter' });
    });

    test('leaves the workload line out without both weeks', () => {
        const wellbeing = change(checkin(58, '2026-11-24'), checkin(72, '2026-12-02'), 'better');
        const summary = mondaySummary(report(weeks({}, { load: 20 }), { who: wellbeing }), TODAY);
        expect(summary.rows.map((row) => row.key)).toEqual(['who']);
    });
});
