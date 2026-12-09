import { get } from "./http";

// The admin overview: counts and averages across everyone, never one person's data. `range` is "12w" or "26w".
// Answers { data } with { range, generatedAt, totals, daily, weekly, usageLabels, minGroup }, or { error }.
// A signed-in student who isn't an admin gets a 404, the same as a page that doesn't exist.
export const fetchAdminOverview = (range) => get(`/api/admin/overview?range=${encodeURIComponent(range)}`);
