// The honesty gate (plan 42, R5). Both versions are dates: bump one whenever the client's wording of
// that text changes, so every saved agreement says which text the student saw.

// The two notes a student ticks before each check-in (answer honestly, not a diagnosis).
export const CHECKIN_ACK_VERSION = '2026-12-10';

// The honesty pledge a student agrees to when making an account (or at the Terms prompt).
export const PLEDGE_VERSION = '2026-12-10';

// The user fields that record agreeing to the pledge now.
export const pledgeAccepted = () => ({ pledgeAcceptedAt: new Date(), pledgeVersion: PLEDGE_VERSION });
