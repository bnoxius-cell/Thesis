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

// Counts this user once for today and once for this week. The day check and the write are one
// atomic update, so two tabs opening at the same moment still count once. A user already counted
// today was counted this week too, so most calls stop after one write that matches nothing.
// Never throws: counting must not break loading the app.
export const markActive = async (userId, now = new Date()) => {
    try {
        const day = manilaDay(now);
        const week = manilaWeek(now);
        const firstToday = await userModel.updateOne(
            { _id: userId, lastActiveDay: { $ne: day } },
            { $set: { lastActiveDay: day } },
            { timestamps: false },
        );
        if (firstToday.modifiedCount !== 1) return;
        await bump('day', day, 'activeUsers');

        const firstThisWeek = await userModel.updateOne(
            { _id: userId, lastActiveWeek: { $ne: week } },
            { $set: { lastActiveWeek: week } },
            { timestamps: false },
        );
        if (firstThisWeek.modifiedCount === 1) await bump('week', week, 'activeUsers');
    } catch (error) {
        console.error('Counting an active user failed:', error);
    }
};

// Never throws: counting must not break signing in.
export const countSignIn = async (now = new Date()) => {
    try {
        await bump('day', manilaDay(now), 'signIns');
    } catch (error) {
        console.error('Counting a sign-in failed:', error);
    }
};
