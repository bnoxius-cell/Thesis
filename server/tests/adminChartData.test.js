import { describe, test, expect } from 'vitest';
import { dailyPoints, hasAverage, tiles, usageRows, weeklyPoints } from '@/features/admin/adminChartData.js';

const week = (key, pss = {}, who = {}) => ({
    week: key,
    signUps: 1,
    pss: { count: 0, people: 0, average: null, ...pss },
    who: { count: 0, people: 0, average: null, ...who },
    usage: { tasks: 2, decks: 1 },
});

describe('dailyPoints', () => {
    test('the newest day is labelled Today and keeps its sign-ins for the tooltip', () => {
        const points = dailyPoints([{ day: '2026-12-08', activeUsers: 4, signIns: 6 }, { day: '2026-12-09', activeUsers: 2, signIns: 3 }]);
        expect(points.map((p) => p.label)).toEqual(['Dec 8', 'Today']);
        expect(points[1]).toMatchObject({ value: 2, details: [{ label: 'Sign-ins', value: 3 }] });
    });
});

describe('weeklyPoints', () => {
    const weekly = [week('2026-11-23', { average: 18.5, people: 4 }), week('2026-11-30')];

    test('a null average stays null, and the week in progress says so', () => {
        const points = weeklyPoints(weekly, (row) => row.pss.average);
        expect(points.map((p) => p.value)).toEqual([18.5, null]);
        expect(points[0].emptyText).toBe('Too few people');
        expect(points[1]).toMatchObject({ label: 'Now', emptyText: 'Week in progress', title: 'This week, from Nov 30' });
    });
});

describe('hasAverage', () => {
    test('is false when every week is a gap, true when one week has an average', () => {
        expect(hasAverage([week('a'), week('b')], 'pss')).toBe(false);
        expect(hasAverage([week('a'), week('b', { average: 20 })], 'pss')).toBe(true);
        expect(hasAverage([], 'pss')).toBe(false);
    });
});

describe('tiles', () => {
    const totals = { people: 142, verified: 100, activeToday: 23, activeThisWeek: 61, signUpsThisWeek: 9, checkinsThisWeek: 17 };

    test('fills the five tiles from the totals', () => {
        const [people, today, thisWeek, signUps, checkins] = tiles(totals);
        expect(people).toMatchObject({ value: 142, hint: '9 new this week' });
        expect(today.hint).toBe('of 100 people');
        expect(thisWeek.hint).toBe('61% of people');
        expect(signUps).toMatchObject({ value: 9, hint: 'Week in progress' });
        expect(checkins.hint).toBe('Week in progress');
    });

    test('an empty week and an empty app say so in words, and never divide by zero', () => {
        const empty = tiles({ people: 0, verified: 0, activeToday: 0, activeThisWeek: 0, signUpsThisWeek: 0, checkinsThisWeek: 0 });
        expect(empty.map((t) => t.hint)).toEqual(['None new this week', 'of 0 people', 'Nobody yet', 'Nobody yet', 'None yet']);
    });
});

describe('usageRows', () => {
    test('adds each labelled thing up over the weeks, biggest first, and counts a missing key as 0', () => {
        const rows = usageRows([week('a'), week('b')], { decks: 'Decks made', tasks: 'Tasks added', files: 'Files uploaded' });
        expect(rows).toEqual([
            { label: 'Tasks added', value: 4 },
            { label: 'Decks made', value: 2 },
            { label: 'Files uploaded', value: 0 },
        ]);
    });
});
