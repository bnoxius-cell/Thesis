import { del, get, patch, post } from "./http";

// Faculty classes and class scans, the teacher's side (plan 44). Shapes are in server/controllers/class*.js.
// Anyone who isn't faculty gets a 404; faculty who haven't accepted the Faculty agreement get 403
// `needs_agreement`. Failures carry the server's plain message.
const classPath = (classId) => `/api/classes/teaching/${encodeURIComponent(classId)}`;
const scanPath = (classId, scanId) => `${classPath(classId)}/scans/${encodeURIComponent(scanId)}`;

export const acceptFacultyAgreement = (version) => post("/api/classes/faculty/agreement", { version });

// { classes: [{ id, name, section, joinCode, memberCount, archivedAt, createdAt }] }, oldest first.
export const fetchTeaching = () => get("/api/classes/teaching");
export const createClass = ({ name, section }) => post("/api/classes/teaching", { name, section });
// A fresh join code; the old one stops working.
export const newClassCode = (classId) => patch(classPath(classId), { newCode: true });

// { members: [{ id, name, avatar }] }
export const fetchMembers = (classId) => get(`${classPath(classId)}/members`);
export const removeMember = (classId, studentId) => del(`${classPath(classId)}/members/${encodeURIComponent(studentId)}`);

// Face descriptors only (engine matchRequest), never pixels. { matchToken, expiresAt, matches: [{ face, studentId, name }] }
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
