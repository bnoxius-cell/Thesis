import userModel from '../models/userModel.js';
import activityStatModel from '../models/activityStatModel.js';
import { addDaysIso } from './weekOverview.js';

// Manila is UTC+8 all year (no daylight saving), so a fixed offset gives its calendar.
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

const manilaClock = (date) => new Date(date.getTime() + MANILA_OFFSET_MS);

// The Manila calendar day of a moment, as YYYY-MM-DD.
export const manilaDay = (date = new Date()) => manilaClock(date).toISOString().slice(0, 10);

// The Monday that starts the Manila week of a moment, as YYYY-MM-DD.
export const manilaWeek = (date = new Date()) => {
    const daysSinceMonday = (manilaClock(date).getUTCDay() + 6) % 7;
    return addDaysIso(manilaDay(date), -daysSinceMonday);
};

// The moment a Manila day (or week, given its Monday) starts.
export const manilaStart = (key) => new Date(`${key}T00:00:00+08:00`);

const bump = (period, key, field) => activityStatModel.updateOne({ period, key }, { $inc: { [field]: 1 } }, { upsert: true });

// Moves the user's marker for this day or week and, only when it moved, counts them. The check and
// the write are one atomic update, so two tabs opening at the same moment still count once.
const countOnce = async (userId, period, field, key) => {
    const first = await userModel.updateOne({ _id: userId, [field]: { $ne: key } }, { $set: { [field]: key } }, { timestamps: false });
    if (first.modifiedCount === 1) await bump(period, key, 'activeUsers');
};

// Counts this user once for today and once for this week. The two run on their own, so a failed
// day count can't lose the week. Never throws: counting must not break loading the app.
export const markActive = async (userId, now = new Date()) => {
    const results = await Promise.allSettled([
        countOnce(userId, 'day', 'lastActiveDay', manilaDay(now)),
        countOnce(userId, 'week', 'lastActiveWeek', manilaWeek(now)),
    ]);
    results
        .filter(({ status }) => status === 'rejected')
        .forEach(({ reason }) => console.error('Counting an active user failed:', reason));
};

// Never throws: counting must not break signing in.
export const countSignIn = async (now = new Date()) => {
    try {
        await bump('day', manilaDay(now), 'signIns');
    } catch (error) {
        console.error('Counting a sign-in failed:', error);
    }
};
