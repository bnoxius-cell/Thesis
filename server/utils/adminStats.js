import userModel from '../models/userModel.js';
import activityStatModel from '../models/activityStatModel.js';
import taskModel from '../models/taskModel.js';
import reviewerModel from '../models/reviewerModel.js';
import flashcardDeckModel from '../models/flashcardDeckModel.js';
import groupMessageModel from '../models/groupMessageModel.js';
import fileModel from '../models/fileModel.js';
import feedbackModel from '../models/feedbackModel.js';
import workloadSnapshotModel from '../models/workloadSnapshotModel.js';
import faceReadingModel from '../models/faceReadingModel.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
import { adminConditions, ADMIN_EMAIL_COLLATION } from './adminAccess.js';
import { manilaDay, manilaWeek, manilaStart } from './activity.js';
import { addDaysIso } from './weekOverview.js';
import { RULES, daysBetween, directionOf } from './progress.js';

// The admin overview: counts and averages across everyone, never one person's data. Nothing
// here returns an id, a name or an email. An average is only sent for a finished week with at
// least MIN_GROUP people, so nobody's own score can be read from it, either directly or by
// watching the current week's average move as one more person checks in. Admin and unverified
// accounts are left out of every number (unverified ones could otherwise pad a group to
// MIN_GROUP); admins' visits and sign-ins are never counted either, see getUserData and login.
// Effectiveness only uses results from before the week in progress, so it can't move between two
// overviews in the same week. Known leftover risk: comparing one finished week's effectiveness with
// the next can still show one person's change if they were the only one whose results moved.
// The heatmap follows the same rule (finished weeks only, cells under MIN_GROUP people hidden), with the
// same leftover risk from one week to the next: a cell going from 3 to 4 says someone new was active then.
// Known leftover risk: a finished week dropping from 4 to 3 people after an account deletion can reveal the deleted person's score, and verified sock-puppet accounts can still pad a group.

export const MIN_GROUP = 3;
export const RANGES = Object.freeze({ '12w': 12, '26w': 26 });
// Effectiveness only counts people whose first and latest results are at least this far apart.
export const EFFECT_MIN_DAYS = 14;
const DAILY_DAYS = 30;
const TIMEZONE = 'Asia/Manila';
// The heatmap's columns, in order, by Manila hour: 6 to 12, 12 to 18, 18 to midnight, midnight to 6.
export const DAY_PARTS = Object.freeze(['morning', 'afternoon', 'evening', 'night']);

// One row per thing students do. Adding a feature to the overview is one more row.
//   userField  the path to the student's id, so admin accounts can be left out
//   dateField  when it happened (default createdAt)
//   filter     optional, for rows that only count some documents
export const USAGE_SOURCES = [
    { key: 'tasks', label: 'Tasks added', model: taskModel, userField: 'owner' },
    { key: 'tasksDone', label: 'Tasks finished', model: taskModel, userField: 'owner', dateField: 'completedAt' },
    { key: 'reviewers', label: 'Reviewers made', model: reviewerModel, userField: 'owner' },
    { key: 'decks', label: 'Flashcard decks made', model: flashcardDeckModel, userField: 'owner' },
    { key: 'messages', label: 'Group messages sent', model: groupMessageModel, userField: 'sender' },
    { key: 'files', label: 'Files uploaded', model: fileModel, userField: 'owner', filter: { state: 'ready' } },
    { key: 'feedback', label: 'Feedback sent', model: feedbackModel, userField: 'user' },
    { key: 'faceChecks', label: 'Face checks done', model: faceReadingModel, userField: 'user' },
];

const weekOfDate = (date) => ({ $dateTrunc: { date, unit: 'week', startOfWeek: 'monday', timezone: TIMEZONE } });
const weekOf = (dateField) => weekOfDate(`$${dateField}`);
// Workload snapshots store their Manila day as YYYY-MM-DD.
const weekOfDay = weekOfDate({ $dateFromString: { dateString: '$day', timezone: TIMEZONE } });

// Newest last: the `count` keys that end with the one holding `now`.
const lastKeys = (newest, count, stepDays) => Array.from({ length: count }, (_, i) => addDaysIso(newest, (i - count + 1) * stepDays));

const roundTo1 = (value) => Math.round(value * 10) / 10;
const averageFor = (people, average) => (people >= MIN_GROUP ? roundTo1(average) : null);

// How many documents fall in each Manila week since `since`, as a Map of the week's Monday to the count.
export const weeklyCounts = async ({ model, userField, dateField = 'createdAt', filter = {} }, { since, excludeIds }) => {
    const rows = await model.aggregate([
        { $match: { ...filter, [dateField]: { $gte: since }, [userField]: { $nin: excludeIds } } },
        { $group: { _id: weekOf(dateField), count: { $sum: 1 } } },
    ]);
    return new Map(rows.map((row) => [manilaDay(row._id), row.count]));
};

// Per Manila week: how many rows, from how many people, and their average. Each person's rows that
// week are averaged first, so someone with five rows counts once.
const weeklyAverages = (Model, { match, week, value }) => Model.aggregate([
    { $match: match },
    { $group: { _id: { week, user: '$user' }, count: { $sum: 1 }, value: { $avg: value } } },
    { $group: { _id: '$_id.week', count: { $sum: '$count' }, people: { $sum: 1 }, average: { $avg: '$value' } } },
]);

// Check-ins per Manila week: how many, from how many people, and the average score (null below
// MIN_GROUP people).
export const checkinTrend = async (Model, { since, excludeIds }) => {
    const rows = await weeklyAverages(Model, {
        match: { createdAt: { $gte: since }, user: { $nin: excludeIds } },
        week: weekOf('createdAt'),
        value: '$score',
    });
    return new Map(rows.map(({ _id, count, people, average }) => [manilaDay(_id), { count, people, average: averageFor(people, average) }]));
};

// The workload (loadScore, without the check-ins) per Manila week: how many people sent one, and
// their average (null below MIN_GROUP people).
export const loadTrend = async ({ since, excludeIds }) => {
    const rows = await weeklyAverages(workloadSnapshotModel, {
        match: { day: { $gte: manilaDay(since) }, user: { $nin: excludeIds } },
        week: weekOfDay,
        value: '$loadScore',
    });
    return new Map(rows.map(({ _id, people, average }) => [manilaDay(_id), { people, average: averageFor(people, average) }]));
};

// Everything the app already stores with a time and a person, for the heatmap: what people did, their
// check-ins, and the workload snapshot the app sends when it opens. Nothing is recorded for it.
const HEATMAP_SOURCES = [
    ...USAGE_SOURCES,
    { model: PSSResponse, userField: 'user' },
    { model: WHOResponse, userField: 'user' },
    { model: workloadSnapshotModel, userField: 'user' },
];

// When in the week people use the app: per Manila weekday (Monday first) and DAY_PARTS, how many
// different people did something then, from `since` up to `before` (the start of the week in
// progress, so it can't move between two overviews in the same week). A cell under MIN_GROUP people
// is null, an empty one stays 0. Each person counts once per cell, and only the counts leave the pipeline.
export const activityHeatmap = async ({ since, before, excludeIds }) => {
    const branch = ({ userField, dateField = 'createdAt', filter = {} }) => [
        { $match: { ...filter, [dateField]: { $gte: since, $lt: before }, [userField]: { $nin: excludeIds } } },
        { $project: { _id: 0, user: `$${userField}`, at: `$${dateField}` } },
    ];
    const [first, ...rest] = HEATMAP_SOURCES;
    const rows = await first.model.aggregate([
        ...branch(first),
        ...rest.map((source) => ({ $unionWith: { coll: source.model.collection.name, pipeline: branch(source) } })),
        {
            $group: {
                _id: {
                    day: { $isoDayOfWeek: { date: '$at', timezone: TIMEZONE } },
                    // 0 is midnight to 6 (night), 1 morning, 2 afternoon, 3 evening.
                    quarter: { $floor: { $divide: [{ $hour: { date: '$at', timezone: TIMEZONE } }, 6] } },
                    user: '$user',
                },
            },
        },
        { $group: { _id: { day: '$_id.day', quarter: '$_id.quarter' }, people: { $sum: 1 } } },
    ]);
    const people = Array.from({ length: 7 }, () => DAY_PARTS.map(() => 0));
    for (const { _id: { day, quarter }, people: count } of rows) {
        people[day - 1][(quarter + DAY_PARTS.length - 1) % DAY_PARTS.length] = count;
    }
    return people.map((parts) => parts.map((count) => (count === 0 || count >= MIN_GROUP ? count : null)));
};

const NO_CHECKINS = Object.freeze({ count: 0, people: 0, average: null });
const NO_LOAD = Object.freeze({ people: 0, average: null });

// Each person's first and latest value before the week in progress (`before` limits the `at` field:
// a Date for check-ins, a YYYY-MM-DD day for snapshots). Only the two values and their dates leave
// the pipeline, never whose they are.
const firstAndLatest = (Model, { value, at, before, excludeIds }) => Model.aggregate([
    { $match: { user: { $nin: excludeIds }, [at]: { $lt: before } } },
    { $sort: { [at]: 1, _id: 1 } },
    { $group: { _id: '$user', first: { $first: value }, firstAt: { $first: `$${at}` }, latest: { $last: value }, latestAt: { $last: `$${at}` } } },
    { $project: { _id: 0, first: 1, firstAt: 1, latest: 1, latestAt: 1 } },
]);

// Did people get better, stay the same or get worse between their first and latest result? Only
// people whose two results are EFFECT_MIN_DAYS or more apart count (n). Below MIN_GROUP people only
// n is sent, so one person's direction can't be read from it.
export const effectivenessOf = (people, rule) => {
    const changes = people
        .filter(({ firstAt, latestAt }) => daysBetween(firstAt, latestAt) >= EFFECT_MIN_DAYS)
        .map(({ first, latest }) => latest - first);
    const n = changes.length;
    if (n < MIN_GROUP) return { n, meanChange: null, better: null, same: null, worse: null };
    const directions = changes.map((change) => directionOf(change, rule));
    const tally = (direction) => directions.filter((each) => each === direction).length;
    return {
        n,
        meanChange: roundTo1(changes.reduce((sum, change) => sum + change, 0) / n),
        better: tally('better'),
        same: tally('same'),
        worse: tally('worse'),
    };
};

// All time up to the start of `currentWeek` (its Monday, YYYY-MM-DD).
const effectiveness = async (excludeIds, currentWeek) => {
    const weekStart = manilaStart(currentWeek);
    const [pss, who, load] = await Promise.all([
        firstAndLatest(PSSResponse, { value: '$score', at: 'createdAt', before: weekStart, excludeIds }),
        firstAndLatest(WHOResponse, { value: '$score', at: 'createdAt', before: weekStart, excludeIds }),
        firstAndLatest(workloadSnapshotModel, { value: '$loadScore', at: 'day', before: currentWeek, excludeIds }),
    ]);
    return {
        pss: effectivenessOf(pss, RULES.pss),
        who: effectivenessOf(who, RULES.who),
        load: effectivenessOf(load, RULES.load),
    };
};

// Admin and unverified accounts, left out of every number. Emails are matched without regard to
// case: older accounts may have stored theirs with capitals.
const excludedIds = async () => {
    const left = await userModel
        .find({ $or: [{ isAccountVerified: { $ne: true } }, ...adminConditions()] })
        .collation(ADMIN_EMAIL_COLLATION)
        .select('_id')
        .lean();
    return left.map(({ _id }) => _id);
};

const usageLabels = Object.freeze(Object.fromEntries(USAGE_SOURCES.map(({ key, label }) => [key, label])));

const statsByKey = async (period, keys) => {
    const rows = await activityStatModel.find({ period, key: { $in: keys } }).lean();
    return new Map(rows.map((row) => [row.key, row]));
};

export const overview = async ({ range, now = new Date() }) => {
    const weeks = lastKeys(manilaWeek(now), RANGES[range], 7);
    const days = lastKeys(manilaDay(now), DAILY_DAYS, 1);
    const currentWeek = weeks.at(-1);
    const excludeIds = await excludedIds();
    const span = { since: manilaStart(weeks[0]), excludeIds };
    const notAdmin = { $nor: adminConditions() };

    const [people, verified, dayStats, weekStats, signUps, pss, who, load, effect, heatmap, ...usage] = await Promise.all([
        // The only numbers that count unverified accounts: how many signed up, and how many of them verified.
        userModel.countDocuments(notAdmin).collation(ADMIN_EMAIL_COLLATION),
        userModel.countDocuments({ _id: { $nin: excludeIds } }),
        statsByKey('day', days),
        statsByKey('week', weeks),
        weeklyCounts({ model: userModel, userField: '_id' }, span),
        checkinTrend(PSSResponse, span),
        checkinTrend(WHOResponse, span),
        loadTrend(span),
        effectiveness(excludeIds, currentWeek),
        activityHeatmap({ ...span, before: manilaStart(currentWeek) }),
        ...USAGE_SOURCES.map((source) => weeklyCounts(source, span)),
    ]);

    const daily = days.map((day) => ({
        day,
        activeUsers: dayStats.get(day)?.activeUsers ?? 0,
        signIns: dayStats.get(day)?.signIns ?? 0,
    }));
    // The week in progress never shows an average: it changes with each new check-in or snapshot.
    const rowOf = (trend, week, empty) => {
        const row = trend.get(week) ?? empty;
        return week === currentWeek ? { ...row, average: null } : row;
    };
    const weekly = weeks.map((week) => ({
        week,
        signUps: signUps.get(week) ?? 0,
        activeUsers: weekStats.get(week)?.activeUsers ?? 0,
        pss: rowOf(pss, week, NO_CHECKINS),
        who: rowOf(who, week, NO_CHECKINS),
        load: rowOf(load, week, NO_LOAD),
        usage: Object.fromEntries(USAGE_SOURCES.map(({ key }, i) => [key, usage[i].get(week) ?? 0])),
    }));
    const today = daily.at(-1);
    const thisWeek = weekly.at(-1);

    return {
        range,
        generatedAt: now.toISOString(),
        totals: {
            people,
            verified,
            activeToday: today.activeUsers,
            activeThisWeek: thisWeek.activeUsers,
            signUpsThisWeek: thisWeek.signUps,
            checkinsThisWeek: thisWeek.pss.count + thisWeek.who.count,
        },
        daily,
        weekly,
        effectiveness: effect,
        effectMinDays: EFFECT_MIN_DAYS,
        // Finished weeks only, [Monday..Sunday][DAY_PARTS].
        heatmap: { weeks: weeks.length - 1, people: heatmap },
        usageLabels,
        minGroup: MIN_GROUP,
    };
};
