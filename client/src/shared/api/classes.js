import { del, get, patch, post, put } from "./http";

// Faculty classes and class scans (plan 44). Shapes are in server/controllers/class*.js. Failures carry the
// server's plain message. On the teacher's routes anyone who isn't faculty gets a 404, and faculty who
// haven't accepted the Faculty agreement get 403 `needs_agreement`. The student's routes are further down.
const classPath = (classId) => `/api/classes/teaching/${encodeURIComponent(classId)}`;
const scanPath = (classId, scanId) => `${classPath(classId)}/scans/${encodeURIComponent(scanId)}`;

export const acceptFacultyAgreement = (version) => post("/api/classes/faculty/agreement", { version });

// { classes: [{ id, name, section, joinCode, memberCount, archivedAt, lastScanAt, lastMoodAt, createdAt }] },
// oldest first.
export const fetchTeaching = () => get("/api/classes/teaching");
export const createClass = ({ name, section }) => post("/api/classes/teaching", { name, section });
// Only the fields that changed; an empty section clears it. { class }
export const updateClass = (classId, changes) => patch(classPath(classId), changes);
// The class and everything in it: scans, photos, mood readings, memberships.
export const deleteClass = (classId) => del(classPath(classId));
// A fresh join code; the old one stops working.
export const newClassCode = (classId) => patch(classPath(classId), { newCode: true });

// { members: [{ id, name, avatar }] }
export const fetchMembers = (classId) => get(`${classPath(classId)}/members`);
export const removeMember = (classId, studentId) => del(`${classPath(classId)}/members/${encodeURIComponent(studentId)}`);

// Face descriptors only (engine matchRequest), never pixels. { matchToken, expiresAt, matches: [{ face, studentId, name }] },
// with matchToken and expiresAt null when nobody matched.
export const matchScanFaces = (classId, body, { signal } = {}) => post(`${classPath(classId)}/scans/match`, body, { signal });
// multipart: photo (the review JPEG), matchToken, moment, note, results. { report, photoSaved, message? }
export const saveScan = (classId, form) => post(`${classPath(classId)}/scans`, form);

// { scans: [{ id, createdAt, moment, note, facesMatched, counts, photoKeptUntil }] }, newest first.
export const fetchScans = (classId) => get(`${classPath(classId)}/scans`);
// { report }: the summary plus rows [{ studentId, name, band, unsureReason, tension, usual }]. Each call is logged.
export const fetchScan = (classId, scanId) => get(scanPath(classId, scanId));
// { link: { url, expiresAt } }, good for about a minute and logged. 410 once the photo is deleted.
export const fetchScanPhotoLink = (classId, scanId) => post(`${scanPath(classId, scanId)}/photo-link`);
export const deleteScan = (classId, scanId) => del(scanPath(classId, scanId));

const moodPath = (classId, moodId) => `${classPath(classId)}/moods/${encodeURIComponent(moodId)}`;
// Class mood, multipart: photo (the plain JPEG) and reading (the JSON of { noticeConfirmed, noticeVersion,
// moment, note, counts: { relaxed, neutral, tense, unsure }, engineVersion }). { mood, photoSaved, message? }.
// 409 `mode_gap` after a recent scan.
export const saveMood = (classId, form) => post(`${classPath(classId)}/moods`, form);
// { moods: [{ id, createdAt, moment, note, counts, total, photoKeptUntil, photoDeleted }] }, newest first.
export const fetchMoods = (classId) => get(`${classPath(classId)}/moods`);
// { mood }
export const fetchMood = (classId, moodId) => get(moodPath(classId, moodId));
// { link: { url, expiresAt } }, good for about a minute and logged. 404 without a photo, 410 once deleted.
export const fetchMoodPhotoLink = (classId, moodId) => post(`${moodPath(classId, moodId)}/photo-link`);
export const deleteMood = (classId, moodId) => del(moodPath(classId, moodId));

// Class sessions (plans 47 and 51). A session is { id, classId, startedAt, endedAt, state ("recording" |
// "ended"), endReason ("stopped" | "stale" | "limit" | null), seconds, note, sampleCount, totals: { relaxed,
// neutral, tense, unsure, smiling }, intervalSeconds (null for an old video session), photoCount (photos
// still kept), photosKeptUntil }. A sample is { t, relaxed, neutral, tense, unsure, smiling, photoId,
// photoDeleted } with `t` in whole seconds since the camera opened.
const sessionPath = (classId, sessionId) => `${classPath(classId)}/sessions/${encodeURIComponent(sessionId)}`;
const sessionPhotoPath = (classId, sessionId, photoId) =>
  `${sessionPath(classId, sessionId)}/photos/${encodeURIComponent(photoId)}`;
// { noticeConfirmed: true, noticeVersion, engineVersion, intervalSeconds, note? }: records the teacher's
// "my class knows" and ends a session they left running. 201 { session }; 409 `mode_gap` after a recent scan.
export const startSession = (classId, body) => post(`${classPath(classId)}/sessions`, body);
// multipart: photo (the plain JPEG) and sample (the JSON of { t, relaxed, neutral, tense, unsure, smiling }).
// { lastT, photoCount (slots used), photoSaved, message? }; a photo sent again answers 200 too. 409 `retry`
// (send it again), `photos_full` or `session_ended`.
export const sendSessionPhoto = (classId, sessionId, form) => post(`${sessionPath(classId, sessionId)}/photos`, form);
// { link: { url, expiresAt } }, good for about a minute and logged.
export const fetchSessionPhotoLink = (classId, sessionId, photoId) =>
  post(`${sessionPhotoPath(classId, sessionId, photoId)}/link`);
// The photo goes, its counts stay. { session } with its samples.
export const deleteSessionPhoto = (classId, sessionId, photoId) => del(sessionPhotoPath(classId, sessionId, photoId));
// { session }, also when it had already ended; { deleted: true } when it had no photos.
export const finishSession = (classId, sessionId, changes = {}) => post(`${sessionPath(classId, sessionId)}/finish`, changes);
// { sessions }, newest first, without samples.
export const fetchSessions = (classId) => get(`${classPath(classId)}/sessions`);
// { session } with its samples.
export const fetchSession = (classId, sessionId) => get(sessionPath(classId, sessionId));
// { note }. { session } without samples.
export const updateSession = (classId, sessionId, changes) => patch(sessionPath(classId, sessionId), changes);
export const deleteSession = (classId, sessionId) => del(sessionPath(classId, sessionId));

// Face check reports students sent this teacher: { reports: [{ id, studentName, sentAt, expiresAt, viewedAt }] },
// newest first. No numbers in the list.
export const fetchReceivedReports = () => get("/api/classes/faculty/reports");
// { report: { id, studentName, sentAt, expiresAt, snapshot } }. Each call is logged.
export const fetchReceivedReport = (reportId) => get(`/api/classes/faculty/reports/${encodeURIComponent(reportId)}`);

// ---- The student's side: only their own memberships and face enrolment. ----
const minePath = (classId) => `/api/classes/mine/${encodeURIComponent(classId)}`;

// { class: { id, name, section, teacherName, scanOptIn } }. Any case, spaces allowed.
export const joinClass = (code) => post("/api/classes/join", { code });
// { classes: [{ id, name, section, teacherName, scanOptIn }] }, in the order they joined.
export const fetchMyClasses = () => get("/api/classes/mine");
export const leaveClass = (classId) => del(minePath(classId));
// Whether they're in this class's scans. `version` is the consent text they agreed to; opting in without a
// face enrolment answers 409 `needs_enrolment`. Opting out deletes their results and photos in the class.
export const setClassScans = (classId, optIn, version) => put(`${minePath(classId)}/scans`, { optIn, version });
// { results: [{ scanId, date, moment, note, band, usual, photoKeptUntil }] }, newest first.
export const fetchMyResults = (classId) => get(`${minePath(classId)}/results`);

// { enrolled, consentAt }
export const fetchEnrolment = () => get("/api/classes/enrol");
// Face numbers only (three base64 descriptors from the face check engine), never a picture.
export const enrolFace = ({ version, adult, descriptors }) => post("/api/classes/enrol", { version, adult, descriptors });
// Deletes the face numbers, every opt-in, their results and every photo they appear in.
export const unenrolFace = () => del("/api/classes/enrol");
