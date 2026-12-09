import { manilaDay, manilaWeek, manilaStart } from './activity.js';
import { addDaysIso } from './weekOverview.js';

// A student's own progress over time: PSS-10, WHO-5 and the workload (its `loadScore`, which leaves
// the check-ins out). Pure functions; progressController.js loads the rows. Every day is a Manila
// calendar day (YYYY-MM-DD) and every week starts on Monday.

//   7d   one bucket per day for the last 7 days
//   30d  the Monday weeks that touch the last 30 days (the default)
//   all  Monday weeks from the first data, or months once that is more than 26 weeks
export const RANGES = Object.freeze({
    '7d': { days: 7, unit: 'day' },
    '30d': { days: 30, unit: 'week' },
    all: { unit: 'week', monthAfterWeeks: 26 },
});
export const DEFAULT_RANGE = '30d';

// When a change counts. A change of `step` or more is better or worse; anything smaller is about the
// same. With whole scores this matches the owner's "about the same" (PSS-10 within 2 points, WHO-5
// within 10; WHO-5 moves in steps of 4, so a change of exactly 10 can't happen). PSS-10 has no agreed
// minimal change, so 3 is our convention; the workload's 10 is ours too.
export const RULES = Object.freeze({
    pss: Object.freeze({ better: 'lower', step: 3, max: 40 }),
    who: Object.freeze({ better: 'higher', step: 10, max: 100 }),
    load: Object.freeze({ better: 'lower', step: 10, max: 100 }),
});

// Check-ins closer together than this are too close to call a direction.
export const MIN_GAP_DAYS = 7;
// From this many workload days, each end of the comparison is the mean of three days.
const LOAD_AVERAGE_FROM = 6;
const LOAD_AVERAGE_OF = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

const roundTo1 = (value) => Math.round(value * 10) / 10;
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
export const daysBetween = (from, to) => (new Date(to) - new Date(from)) / DAY_MS;

const mondayOf = (day) => manilaWeek(manilaStart(day));
const monthOf = (day) => `${day.slice(0, 7)}-01`;
const nextMonth = (month) => {
    const date = new Date(`${month}T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + 1);
    return date.toISOString().slice(0, 10);
};

// Consecutive buckets from the one holding `first` to the one holding `last`.
const spans = (first, last, next) => {
    const buckets = [];
    for (let start = first; start <= last; start = next(start)) {
        const end = addDaysIso(next(start), -1);
        buckets.push({ start, end });
    }
    return buckets;
};

// The buckets a range is drawn in, oldest first, each `{ start, end }` (both days included).
export const bucketsFor = (range, now = new Date(), firstDataAt = null) => {
    const { days, monthAfterWeeks } = RANGES[range];
    const today = manilaDay(now);
    if (range === '7d') {
        return { unit: 'day', buckets: spans(addDaysIso(today, 1 - days), today, (day) => addDaysIso(day, 1)) };
    }
    const first = days ? addDaysIso(today, 1 - days) : manilaDay(firstDataAt ?? now);
    const weeks = spans(mondayOf(first), mondayOf(today), (monday) => addDaysIso(monday, 7));
    if (monthAfterWeeks && weeks.length > monthAfterWeeks) {
        return { unit: 'month', buckets: spans(monthOf(first), monthOf(today), nextMonth) };
    }
    return { unit: 'week', buckets: weeks };
};

const inside = ({ start, end }) => ({ day }) => day >= start && day <= end;

// Per bucket: the latest PSS-10 and WHO-5, the average workload and how many days it is from, tasks
// finished and check-ins taken. A measure with nothing in the bucket is null. Points carry their
// Manila `day` and are oldest first.
export const seriesFor = ({ pss = [], who = [], load = [], tasksDone = [] }, buckets) => buckets.map((bucket) => {
    const within = inside(bucket);
    const pssIn = pss.filter(within);
    const whoIn = who.filter(within);
    const loadIn = load.filter(within);
    return {
        start: bucket.start,
        end: bucket.end,
        pss: pssIn.at(-1)?.value ?? null,
        who: whoIn.at(-1)?.value ?? null,
        load: loadIn.length ? Math.round(mean(loadIn.map(({ value }) => value))) : null,
        loadDays: loadIn.length,
        tasksDone: tasksDone.filter(within).length,
        checkins: pssIn.length + whoIn.length,
    };
});

// 'better', 'same' or 'worse' for a change (after minus before) under one of the RULES.
export const directionOf = (change, rule) => {
    if (Math.abs(change) < rule.step) return 'same';
    const improved = rule.better === 'lower' ? change < 0 : change > 0;
    return improved ? 'better' : 'worse';
};

const point = ({ value, at }) => ({ value, at });

const result = (before, after, rule, minGapDays) => {
    const change = roundTo1(after.value - before.value);
    const tooClose = daysBetween(before.at, after.at) < minGapDays;
    return { before, after, change, direction: tooClose ? 'tooClose' : directionOf(change, rule) };
};

// Before and after for one measure. `points` are this range's results, oldest first, each
// `{ value, at }`; `prior` is the latest result before the range, or null.
//   nothing at all                  → null
//   nothing in range, one before    → { latestBefore }
//   one in range, nothing before    → { only }: the starting point
//   one in range, one before        → before is the earlier one, flagged fromBeforeRange
//   two or more                     → the first and the latest in range
// Results less than `minGapDays` apart are 'tooClose' (values still sent); otherwise the change
// is 'better', 'same' or 'worse' by the rule.
export const compare = (points, prior, rule, { minGapDays = MIN_GAP_DAYS } = {}) => {
    if (!points.length) return prior ? { latestBefore: point(prior) } : null;
    if (points.length === 1 && !prior) return { only: point(points[0]) };
    const before = points.length === 1 ? { ...point(prior), fromBeforeRange: true } : point(points[0]);
    return result(before, point(points.at(-1)), rule, minGapDays);
};

// The workload has a reading most days, so one odd day shouldn't decide it: from 6 days on, each end
// is the mean of 3 days (`at` is the first day of the first three and the last day of the last
// three). With fewer days it is a plain compare. Deliberately unlike plan 42 (P1, the 'tooClose'
// rule), the workload has no minimum gap: it is read daily and meant to show change within a week,
// so a 7-day gap would make the 7-day range always 'tooClose'.
export const compareLoad = (days, prior, rule = RULES.load) => {
    if (days.length < LOAD_AVERAGE_FROM) return compare(days, prior, rule, { minGapDays: 0 });
    const ends = [days.slice(0, LOAD_AVERAGE_OF), days.slice(-LOAD_AVERAGE_OF)];
    const [before, after] = ends.map((group) => ({ value: roundTo1(mean(group.map(({ value }) => value))), averageOf: group.length }));
    return result({ ...before, at: days[0].at }, { ...after, at: days.at(-1).at }, rule, 0);
};

// Splits oldest-first points at the range's first day: those inside, and the latest one before it.
const splitAt = (points, firstDay) => {
    const from = points.findIndex(({ day }) => day >= firstDay);
    const inRange = from === -1 ? [] : points.slice(from);
    const before = from === -1 ? points : points.slice(0, from);
    return { inRange, prior: before.at(-1) ?? null };
};

// When the student's first check-in or workload reading was, or null with neither.
const firstDataOf = ({ pss, who, load }) => {
    const firsts = [pss[0]?.at, who[0]?.at, load[0] && manilaStart(load[0].day)].filter(Boolean);
    return firsts.length ? new Date(Math.min(...firsts.map((at) => new Date(at).getTime()))) : null;
};

// Everything GET /api/progress sends. Each list is oldest first:
//   pss, who   `{ value, at }` check-ins (at = when it was taken)
//   load       `{ value, day }` daily workload readings (value = loadScore)
//   tasksDone  dates tasks were finished
export const progressReport = ({ range, now = new Date(), pss = [], who = [], load = [], tasksDone = [] }) => {
    const withDay = (rows) => rows.map((row) => ({ ...row, day: manilaDay(new Date(row.at)) }));
    const data = {
        pss: withDay(pss),
        who: withDay(who),
        load: load.map(({ value, day }) => ({ value, at: day, day })),
        tasksDone: tasksDone.map((at) => ({ day: manilaDay(new Date(at)) })),
    };
    const firstDataAt = firstDataOf(data);
    const { unit, buckets } = bucketsFor(range, now, firstDataAt);
    const firstDay = buckets[0].start;
    const [pssSplit, whoSplit, loadSplit] = [data.pss, data.who, data.load].map((points) => splitAt(points, firstDay));

    return {
        range,
        unit,
        buckets: seriesFor(data, buckets),
        compare: {
            pss: compare(pssSplit.inRange, pssSplit.prior, RULES.pss),
            who: compare(whoSplit.inRange, whoSplit.prior, RULES.who),
            load: compareLoad(loadSplit.inRange, loadSplit.prior),
        },
        firstDataAt,
        rules: RULES,
    };
};
