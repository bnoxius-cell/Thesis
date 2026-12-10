import { get, post, request } from "./http";

// The admin overview: counts and averages across everyone, never one person's data. `range` is "12w" or "26w".
// Answers { data } with { range, generatedAt, totals, daily, weekly, effectiveness, effectMinDays, heatmap,
// usageLabels, minGroup }, or { error }. A signed-in student who isn't an admin gets a 404, the same as a
// page that doesn't exist.
export const fetchAdminOverview = (range) => get(`/api/admin/overview?range=${encodeURIComponent(range)}`);

// The same overview's weekly rows as CSV text, averages hidden the same way: { data } (the text) or { error }.
export const fetchAdminCsv = (range) =>
  request("get", `/api/admin/overview/csv?range=${encodeURIComponent(range)}`, undefined, { responseType: "text" });

// The people who can see the admin page: { admins: [{ email, name, source: "env" | "granted", grantedBy, grantedAt }] }.
// "env" admins are set in the server settings and can't be removed here. Adding and removing answer with the
// new list. Failures carry the server's plain message (400 bad email or removing yourself, 404 no verified
// account with that email, 409 already or not an admin, 429 too many changes).
export const fetchAdmins = () => get("/api/admin/admins");
export const addAdmin = (email) => post("/api/admin/admins", { email });
export const removeAdmin = (email) => request("delete", "/api/admin/admins", { email });

// Who is faculty (plan 44), changed the same way as admins: { faculty: [{ email, name, grantedBy, grantedAt }] }.
export const fetchFaculty = () => get("/api/admin/faculty");
export const addFaculty = (email) => post("/api/admin/faculty", { email });
export const removeFaculty = (email) => request("delete", "/api/admin/faculty", { email });
