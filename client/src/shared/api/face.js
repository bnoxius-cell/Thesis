import { del, get, post } from "./http";

// The consent text the student agrees to on the face check's first screen. It must match
// FACE_CONSENT_VERSION in server/utils/faceCheck.js: the server refuses any other version, so bump both
// together when that text changes.
export const FACE_CONSENT_VERSION = "2026-12-09";

// Whether the account has agreed to the consent text this build shows. A student who agreed to an older
// version counts as not agreed, so the consent screen asks again. `user` is the account from /api/user/data.
export const hasFaceConsent = (user) => Boolean(user?.faceConsentAt) && user.faceConsentVersion === FACE_CONSENT_VERSION;

// Turns the face check on. Answers { data: { faceConsentAt } } or { error }.
export const giveFaceConsent = () => post("/api/face/consent", { version: FACE_CONSENT_VERSION });

// Turns it off and deletes every reading. Answers { data: { deleted } } or { error }.
export const withdrawFaceConsent = () => del("/api/face/consent");

// Saves one reading's numbers ({ tension, blinkPerMin, quality, modelVersion } from useFaceCheck),
// optionally linked to the check-in it followed ({ kind: "pss" | "who", id }). Nothing else is ever
// sent: no picture, no landmarks. Answers { data: { id, reading } } or { error } (403 without consent,
// 429 past the daily limit, with a plain message either way).
export const saveFaceReading = (reading, checkIn = null) => post("/api/face/readings", { ...reading, checkIn });

// The student's own readings, newest first: { data: { readings: [{ tension, blinkPerMin, quality, createdAt }] } }.
export const fetchFaceReadings = (limit = 20) => get(`/api/face/readings?limit=${limit}`);

// Deletes one of the student's own readings, by the id saveFaceReading answered with. Answers { data } or { error }.
export const deleteFaceReading = (id) => del(`/api/face/readings/${encodeURIComponent(id)}`);

// Deletes every reading and leaves the face check on. Answers { data: { deleted } } or { error }.
export const deleteFaceReadings = () => del("/api/face/readings");

// ---- The face check report, and sending it to a teacher (plan 44, R1) ----

// The student's own report as it would be sent now: { report: { from, to, readings: [{ at, tension,
// comparison }], count, latest, median, blinkAverage, trend, checkIns } }. Numbers only.
export const fetchFaceReport = () => get("/api/face/reports/preview");

// Teachers of the student's classes: { recipients: [{ id, name, className }] }.
export const fetchReportRecipients = () => get("/api/face/reports/recipients");

// Freezes the report and sends it to one teacher. `adult` must be true; check-in scores go only when
// `includeCheckIns` is true. Answers { data: { sent: { id, teacherName, sentAt, expiresAt } } } or { error }.
export const sendFaceReport = ({ facultyId, includeCheckIns, adult }) => post("/api/face/reports", { facultyId, includeCheckIns, adult });

// What the student sent that their teachers can still see: { sent: [{ id, teacherName, sentAt, expiresAt }] }.
export const fetchSentReports = () => get("/api/face/reports/sent");

// Takes one back: the teacher can't open it any more.
export const takeBackReport = (id) => del(`/api/face/reports/sent/${encodeURIComponent(id)}`);
