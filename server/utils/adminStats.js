import userModel from '../models/userModel.js';
import activityStatModel from '../models/activityStatModel.js';
import taskModel from '../models/taskModel.js';
import reviewerModel from '../models/reviewerModel.js';
import flashcardDeckModel from '../models/flashcardDeckModel.js';
import groupMessageModel from '../models/groupMessageModel.js';
import fileModel from '../models/fileModel.js';
import feedbackModel from '../models/feedbackModel.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
import { adminEmails } from './adminAccess.js';
import { manilaDay, manilaWeek, manilaStart } from './activity.js';
import { addDaysIso } from './weekOverview.js';

// The admin overview: counts and averages across everyone, never one person's data. Nothing
// here returns an id, a name or an email. An average is only sent for a finished week with at
// least MIN_GROUP people, so nobody's own score can be read from it, either directly or by
// watching the current week's average move as one more person checks in. Admin and unverified
// accounts are left out of every number (unverified ones could otherwise pad a group to
// MIN_GROUP); admins' visits and sign-ins are never counted either, see getUserData and login.
// Known leftover risk: a finished week dropping from 4 to 3 people after an account deletion can reveal the deleted person's score, and verified sock-puppet accounts can still pad a group.

export const MIN_GROUP = 3;
export const RANGES = Object.freeze({ '12w': 12, '26w': 26 });
const DAILY_DAYS = 30;
const TIMEZONE = 'Asia/Manila';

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
];

const weekOf = (dateField) => ({ $dateTrunc: { date: `$${dateField}`, unit: 'week', startOfWeek: 'monday', timezone: TIMEZONE } });

// Newest last: the `count` keys that end with the one holding `now`.
const lastKeys = (newest, count, stepDays) => Array.from({ length: count }, (_, i) => addDaysIso(newest, (i - count + 1) * stepDays));

const roundTo1 = (value) => Math.round(value * 10) / 10;

// How many documents fall in each Manila week since `since`, as a Map of the week's Monday to the count.
export const weeklyCounts = async ({ model, userField, dateField = 'createdAt', filter = {} }, { since, excludeIds }) => {
    const rows = await model.aggregate([
        { $match: { ...filter, [dateField]: { $gte: since }, [userField]: { $nin: excludeIds } } },
        { $group: { _id: weekOf(dateField), count: { $sum: 1 } } },
    ]);
    return new Map(rows.map((row) => [manilaDay(row._id), row.count]));
};

// Check-ins per Manila week: how many, from how many people, and the average score. Each person's
// check-ins that week are averaged first, so someone who checks in five times counts once. The
// average is null below MIN_GROUP people.
export const checkinTrend = async (Model, { since, excludeIds }) => {
    const rows = await Model.aggregate([
        { $match: { createdAt: { $gte: since }, user: { $nin: excludeIds } } },
        { $group: { _id: { week: weekOf('createdAt'), user: '$user' }, count: { $sum: 1 }, score: { $avg: '$score' } } },
        { $group: { _id: '$_id.week', count: { $sum: '$count' }, people: { $sum: 1 }, average: { $avg: '$score' } } },
    ]);
    return new Map(rows.map(({ _id, count, people, average }) => [manilaDay(_id), {
        count,
        people,
        average: people >= MIN_GROUP ? roundTo1(average) : null,
    }]));
};

const NO_CHECKINS = Object.freeze({ count: 0, people: 0, average: null });

// Admin and unverified accounts, left out of every number. Emails are matched without regard to
// case: older accounts may have stored theirs with capitals.
const excludedIds = async () => {
    const left = await userModel
        .find({ $or: [{ isAccountVerified: { $ne: true } }, { email: { $in: adminEmails() } }] })
        .collation({ locale: 'en', strength: 2 })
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
    const notAdmin = { email: { $nin: adminEmails() } };

    const [people, verified, dayStats, weekStats, signUps, pss, who, ...usage] = await Promise.all([
        // The only numbers that count unverified accounts: how many signed up, and how many of them verified.
        userModel.countDocuments(notAdmin).collation({ locale: 'en', strength: 2 }),
        userModel.countDocuments({ _id: { $nin: excludeIds } }),
        statsByKey('day', days),
        statsByKey('week', weeks),
        weeklyCounts({ model: userModel, userField: '_id' }, span),
        checkinTrend(PSSResponse, span),
        checkinTrend(WHOResponse, span),
        ...USAGE_SOURCES.map((source) => weeklyCounts(source, span)),
    ]);

    const daily = days.map((day) => ({
        day,
        activeUsers: dayStats.get(day)?.activeUsers ?? 0,
        signIns: dayStats.get(day)?.signIns ?? 0,
    }));
    // The week in progress never shows an average: it changes with each new check-in.
    const checkinsOf = (trend, week) => {
        const row = trend.get(week) ?? NO_CHECKINS;
        return week === currentWeek ? { ...row, average: null } : row;
    };
    const weekly = weeks.map((week) => ({
        week,
        signUps: signUps.get(week) ?? 0,
        activeUsers: weekStats.get(week)?.activeUsers ?? 0,
        pss: checkinsOf(pss, week),
        who: checkinsOf(who, week),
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
        usageLabels,
        minGroup: MIN_GROUP,
    };
};
