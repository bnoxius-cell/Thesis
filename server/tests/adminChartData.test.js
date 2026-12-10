import { describe, test, expect } from 'vitest';
import { dailyPoints, hasAverage, hasHeatmap, heatmapRows, outcomes, tiles, usageRows, weeklyPoints } from '@/features/admin/adminChartData.js';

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

describe('outcomes', () => {
    const hidden = (n) => ({ n, meanChange: null, better: null, same: null, worse: null });

    test('splits each measure into better, about the same and worse, or hides the split', () => {
        const [pss, who, load] = outcomes({
            pss: { n: 34, meanChange: -2.1, better: 18, same: 9, worse: 7 },
            who: hidden(2),
            load: hidden(0),
        });
        expect(pss).toMatchObject({ key: 'pss', title: 'Stress (PSS-10)', n: 34 });
        expect(pss.parts).toEqual([
            { label: '18 better', value: 18, tone: 'good' },
            { label: '9 about the same', value: 9, tone: 'same' },
            { label: '7 worse', value: 7, tone: 'watch' },
        ]);
        expect(who).toMatchObject({ title: 'Wellbeing (WHO-5)', n: 2, parts: null });
        expect(load).toMatchObject({ title: 'Workload', n: 0, parts: null });
    });
});

describe('heatmapRows', () => {
    const empty = () => Array.from({ length: 7 }, () => [0, 0, 0, 0]);

    test('shades each cell against the busiest one in four steps; 0 stays 0 and hidden stays null', () => {
        const people = empty();
        people[0] = [8, 3, null, 0];
        people[6] = [1, 2, 4, 6];
        const rows = heatmapRows(people, 3);
        expect(rows.map((row) => row.label)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
        expect(rows[0].cells.map((cell) => cell.level)).toEqual([4, 2, null, 0]);
        expect(rows[6].cells.map((cell) => cell.level)).toEqual([1, 1, 2, 3]);
        expect(rows[0].cells.map((cell) => cell.text)).toEqual([
            'Mon morning: 8 people', 'Mon afternoon: 3 people', 'Mon evening: fewer than 3 people', 'Mon night: 0 people',
        ]);
        expect(rows[6].cells[0].text).toBe('Sun morning: 1 person');
    });

    test('hasHeatmap is false until some cell has people in it', () => {
        expect(hasHeatmap(empty())).toBe(false);
        const hiddenOnly = empty();
        hiddenOnly[2][1] = null;
        expect(hasHeatmap(hiddenOnly)).toBe(false);
        hiddenOnly[3][3] = 5;
        expect(hasHeatmap(hiddenOnly)).toBe(true);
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
