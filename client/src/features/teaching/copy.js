// Every word of the faculty pages (plan 44, section 5 wording rules; frames on Figma page "Class scans (44)").
// A reading is "an estimate from facial expression": never a stress level, emotion, mental state or diagnosis.
// Pure, so the server's tests can import it (relative import for the same reason).
import { dayOf } from "../../shared/lib/dates.js";

// The text a teacher accepts (frame 486:2690). Keep the version equal to the server's
// FACULTY_AGREEMENT_VERSION (a test checks it) and bump both when the points change.
export const FACULTY_AGREEMENT_VERSION = "2026-12-10";
export const AGREEMENT_TITLE = "Before you use faculty tools";
export const AGREEMENT_POINTS = [
  "Use class scans only for your own classes.",
  "A result is an estimate from one facial expression. It is not a stress level or a diagnosis.",
  "Never use results for grades, discipline or to single anyone out.",
  "Do not keep or share your own copies of class photos.",
  "Students may say no, and that changes nothing for them.",
  "Every time you open a result or photo, it is logged.",
];

// The server's limits (facultyClassModel.js, classScanModel.js).
export const LIMITS = { className: 80, section: 40, note: 80 };

export const MOMENTS = [
  { value: "before", label: "Before a task" },
  { value: "after", label: "After a task" },
  { value: "other", label: "Other" },
];

export const SCAN_TIPS = [
  "Stand at the front with good light.",
  "Faces should look toward the camera.",
  "For a big room, take it in two halves.",
];
export const SCAN_PRIVACY = "The photo is checked on this device. Face numbers are sent to find who agreed, and everyone else is pixelated before the photo is sent.";

// Why a scan stopped: [title, body]. `server` and `stale` take the server's own message as the body.
export const SCAN_FAILURES = {
  photo: ["We couldn't open that photo", "Choose a JPG or PNG photo, or take a new one."],
  noFaces: ["No faces found", "Take it from the front, in good light, with faces toward the camera."],
  tooSmall: ["The faces are too small", "Move closer, or take two photos of half the room each."],
  nobody: ["Nobody matched", "No face in this photo matched a student who agreed to scans in this class. Nothing was saved."],
  engine: ["The scan didn't finish", "Check your connection and try again. Nothing was saved."],
  server: ["The scan didn't finish"],
  stale: ["Nothing was saved"],
};

export const REPORT_NOTICE_TITLE = "How tense faces looked in this photo";
export const REPORT_NOTICE =
  "An estimate from facial expression only. It can be wrong and is not a stress level or a diagnosis. Use it to decide whether to check in with the class, never to grade or single anyone out.";

// The server's bands (utils/classScan.js SCAN_BANDS), in the order the report counts them.
export const BANDS = [
  { key: "relaxed", label: "Looked relaxed", tone: "good" },
  { key: "neutral", label: "Looked neutral", tone: "neutral" },
  { key: "tense", label: "Looked tense", tone: "watch" },
  { key: "unsure", label: "Couldn't tell", tone: "neutral" },
];
export const bandOf = (key) => BANDS.find((band) => band.key === key) ?? BANDS[BANDS.length - 1];

export const UNSURE_NOTES = {
  small_face: "Face too small to read",
  low_score: "Face not clear enough",
  turned: "Face turned away",
  dark: "Too dark to read",
  unclear: "Expression not clear",
};
const USUAL_NOTES = {
  "more-tense": "More tense than their usual",
  usual: "About their usual",
  "more-relaxed": "More relaxed than their usual",
};

// The line under a student's name in a report.
export const rowNote = ({ band, unsureReason, usual }) => {
  if (band === "unsure") return UNSURE_NOTES[unsureReason] ?? UNSURE_NOTES.low_score;
  return usual ? USUAL_NOTES[usual.kind] : "Not enough earlier scans to compare";
};

// "After a task · Quiz 2"
export const scanTitle = ({ moment, note }) =>
  [MOMENTS.find((m) => m.value === moment)?.label ?? "Class scan", note].filter(Boolean).join(" · ");

// "Dec 11 · 12 matched · photo kept until Jan 10"
export const scanMeta = ({ createdAt, facesMatched, photoKeptUntil }) =>
  [dayOf(createdAt), `${facesMatched} matched`, photoKeptUntil ? `photo kept until ${dayOf(photoKeptUntil)}` : "no photo kept"].join(" · ");

export const reportFooter = ({ photoKeptUntil }) =>
  `${photoKeptUntil ? `Photo is deleted ${dayOf(photoKeptUntil)}.` : "No photo is kept."} Results stay. Opening this page is logged.`;
