import { manilaDay } from './activity.js';

// The same check-in can't be taken again within this many days, counted in Manila calendar days. The app
// keeps its own copy (CHECKIN_RETAKE_DAYS in client/src/utils/workload.js) and a test keeps them equal.
export const CHECKIN_RETAKE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

// Why this check-in can't be taken yet, as a plain sentence, or null when it can.
export const retakeRefusal = (name, lastTaken, now = new Date()) => {
    if (!lastTaken) return null;
    const daysAgo = Math.max(0, (Date.parse(manilaDay(now)) - Date.parse(manilaDay(lastTaken))) / DAY_MS);
    const wait = CHECKIN_RETAKE_DAYS - daysAgo;
    if (wait <= 0) return null;

    const ago = daysAgo === 0 ? 'today' : daysAgo === 1 ? 'yesterday' : `${daysAgo} days ago`;
    return `You did a ${name} check-in ${ago}. You can't retake it within ${CHECKIN_RETAKE_DAYS} days, `
        + `so you can check in again in ${wait} ${wait === 1 ? 'day' : 'days'}.`;
};
