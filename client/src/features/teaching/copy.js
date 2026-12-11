// Every word of the faculty pages (plan 44, section 5 wording rules; frames on Figma pages "Class scans (44)"
// and "Class mood (45)").
// A reading is "an estimate from facial expression": never a stress level, emotion, mental state or diagnosis.
// Pure, so the server's tests can import it (relative import for the same reason).
import { dateTimeOf, dayOf, timeOf } from "../../shared/lib/dates.js";
import { moodVerdict, readableCount } from "./engine/moodBands.js";

// The text a teacher accepts (frame 487:665). Keep the version equal to the server's
// FACULTY_AGREEMENT_VERSION (a test checks it) and bump both when the points change.
export const FACULTY_AGREEMENT_VERSION = "2026-12-11.3";
export const AGREEMENT_TITLE = "Before you use faculty tools";
export const AGREEMENT_POINTS = [
  "Use class mood, class sessions and class scans only for your own classes, and only when everyone in view is 18 or older.",
  "Before every class mood photo, tell the class what it is for and that the photo is kept for 30 days, and let anyone who does not want to be included step out of the shot. Students may also say no to class scans and to sending reports. Saying no must change nothing for them.",
  "Before every class session recording, tell the class you're recording video and why, and let anyone who doesn't want to be recorded sit out of view. Keep StressCare on screen while you record; never record secretly.",
  "A result is an estimate from facial expression in a photo or a recording. It can be wrong, and it is not a stress level or a diagnosis.",
  "Never try to work out one person's result from class mood or from a class session, for example by comparing it with a class scan, by putting a class mood photo through a class scan or any other face tool, or by comparing photos of almost the same group. Never write students' names in class mood notes.",
  "Never use results for grades or discipline, or to single anyone out.",
  "Class mood photos are kept for 30 days and only you can open them. If a student asks for a photo to be removed, delete that reading. Do not keep or share your own copies of class photos or of anything a student sent you. If your phone saved a copy, delete it.",
  "Every time you open a class scan's results, a class photo or a sent report, it is logged.",
  "Class session videos stay in the browser on the device you recorded with. Use your own device, don't copy, share or upload them, and delete them when you no longer need them or if a student asks.",
];

// The server's limits (facultyClassModel.js, classScanModel.js).
export const LIMITS = { className: 80, section: 40, note: 80 };

export const SCAN_TIPS = [
  "Stand at the front with good light.",
  "Faces should look toward the camera.",
  "For a big room, take it in two halves.",
];
export const SCAN_PRIVACY = "The photo is checked on this device. Face numbers, not pictures, are sent for the faces in it to find who agreed, and numbers that match nobody are dropped. Everyone else is pixelated before the photo is sent.";
export const NOTE_HINT = "Students see this note on their class page.";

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

// "Dec 11 · 12 matched · photo kept until Jan 10"
export const scanMeta = ({ createdAt, facesMatched, photoKeptUntil }) =>
  [dayOf(createdAt), `${facesMatched} matched`, photoKeptUntil ? `photo kept until ${dayOf(photoKeptUntil)}` : "no photo kept"].join(" · ");

export const reportFooter = ({ photoKeptUntil }) =>
  `${photoKeptUntil ? `Photo is deleted ${dayOf(photoKeptUntil)}.` : "No photo is kept."} Results stay. Opening this page is logged.`;

// ---- Class mood (plan 45; frames on Figma page "Class mood (45)"). ----

// What a teacher ticks before every photo. Keep the version equal to the server's MOOD_NOTICE_VERSION
// (a test checks it) and bump both when the points change.
export const MOOD_NOTICE_VERSION = "2026-12-11.2";
export const MOOD_NOTICE_POINTS = [
  "I told the class I'm taking a class mood photo, what it's for, and that the photo is kept for 30 days",
  "Anyone who didn't want to be included is out of the shot",
  "Everyone in the photo is 18 or older",
];
export const MOOD_NOTICE_HINT = "Tick all three to continue. You'll be asked before every photo.";
export const MOOD_TIPS = [
  "Shoot from the front, in good light.",
  "Faces should look toward the camera.",
  "Closer, well lit faces read best.",
];
export const MOOD_PRIVACY =
  "Faces are read on this device. When you save, the photo is kept for 30 days so you can look back at it. Only you can open it.";
export const MOOD_PHOTO_KEPT = "When you save, the photo is kept for 30 days. Only you can open it.";
export const MOOD_DISCARD_NOTE = "If you discard it, nothing is saved.";
export const MOOD_NOTE_HINT = "Only you see this note. Don't write students' names.";

// Why a reading stopped: [title, body, button]. `gap` takes the server's own message as the body.
export const MOOD_FAILURES = {
  photo: ["That photo can't be opened", "Choose a JPG or PNG photo.", "Choose another"],
  noFaces: ["No faces found", "Try a closer photo with faces toward the camera.", "Try again"],
  tooFew: ["No face could be read", "Try a closer photo in better light. Nothing was saved.", "Try again"],
  engine: ["The reading didn't finish", "Nothing was saved. Check your connection and try again.", "Try again"],
  gap: ["Not yet for this class", undefined, "Back to class"],
};

export const MOOD_DISCLAIMER = "How faces looked in this photo. An estimate from facial expression only. It can be wrong and isn't a stress level or a diagnosis. Use it to decide whether to check in with the class, never to grade or single anyone out.";
export const MOOD_LIST_DISCLAIMER = "An estimate from facial expression. It can be wrong and isn't a stress level or a diagnosis.";

// Whether a saved reading still has its photo.
export const moodPhotoLine = ({ photoKeptUntil, photoDeleted }) => {
  if (photoKeptUntil) return `Photo kept until ${dayOf(photoKeptUntil)}`;
  return photoDeleted ? "Photo deleted" : "No photo kept";
};

// "14 relaxed · 9 neutral · 5 tense · 4 couldn't tell"
export const moodLine = ({ relaxed, neutral, tense, unsure }) =>
  `${relaxed} relaxed · ${neutral} neutral · ${tense} tense · ${unsure} couldn't tell`;

// ---- The result of one reading (Figma 489:689 desktop, 489:763 phone). ----

export const BAND_NAMES = { relaxed: "Relaxed", neutral: "Neutral", tense: "Tense" };
const MOOD_ADVICE = {
  relaxed: "A good moment to carry on as planned, or to try something harder.",
  neutral: "A quick question or short poll can show how the class is really doing.",
  tense: "Consider a short breather, or ask what's unclear before moving on.",
  mixed: "People looked different from each other. Check in with the whole class before moving on.",
};
const ONE_FACE_ADVICE = "One face can't describe a class. Take the photo with more of the class in it.";

export const facesText = (count) => (count === 1 ? "1 face" : `${count} faces`);

// "28 faces found, 25 read"
export const facesFoundLine = (counts) => {
  const readable = readableCount(counts);
  return `${facesText(readable + counts.unsure)} found, ${readable} read`;
};

// The result's heading: how the one face looked, or the room. Null when nothing was read.
export function verdictHeading(counts) {
  const verdict = moodVerdict(counts);
  if (!verdict) return null;
  if (readableCount(counts) === 1) {
    return `${counts.unsure ? "The one face that could be read" : "This face"} looked ${verdict}`;
  }
  return verdict === "mixed" ? "A mixed room" : `Mostly ${verdict}`;
}

export const moodAdvice = (counts) => (readableCount(counts) === 1 ? ONE_FACE_ADVICE : MOOD_ADVICE[moodVerdict(counts)]);

// The faces left out of the result, or null when every face was read.
export function unreadLine(counts) {
  const { unsure } = counts;
  if (!unsure) return null;
  const readable = readableCount(counts);
  let line = `${facesText(unsure)} couldn't be read`;
  // With one readable face there are no percentages to leave anything out of.
  if (readable > 1) line += unsure === 1 ? " and isn't in the percentages" : " and aren't in the percentages";
  return unsure > readable ? `${line}. Treat this as a rough picture.` : `${line}.`;
}

// The ways to read a class, class mood first. `path` is under /teaching/:classId, `blockedBy` the
// class's save time that closes this one for a while, `after` how the screen names it.
export const READING_OPTIONS = [
  {
    path: "mood",
    title: "Class mood",
    body: "How faces looked overall, with no names. The photo is kept for 30 days, only for you. Everyone in the photo is read, so tell the class first.",
    blockedBy: "lastScanAt",
    after: "class scan",
  },
  {
    path: "scan",
    title: "Class scan (named)",
    body: "Results by name, only for students who switched scans on for this class. Everyone else is pixelated.",
    blockedBy: "lastMoodAt",
    after: "class mood",
  },
  {
    path: "session",
    title: "Class session (recording)",
    body: "Record the class and see how faces looked over time, with no names. The video stays on this device. Tell the class first.",
    blockedBy: "lastScanAt",
    after: "class scan",
  },
];

// The server's MODE_GAP_HOURS (utils/classMood.js; a test keeps them equal). The server enforces it; this
// only greys the choice out.
export const MODE_GAP_HOURS = 12;

// When the gap after `lastAt` ends, or null when it's over (or there was nothing).
export function gapEnd(lastAt, now = new Date()) {
  if (!lastAt) return null;
  const end = new Date(new Date(lastAt).getTime() + MODE_GAP_HOURS * 60 * 60 * 1000);
  return end > now ? end : null;
}

// "Available after 10:20 PM, 12 hours after the last class mood." The date is added when it isn't today.
export function gapNote(end, after, now = new Date()) {
  const when = end.toDateString() === now.toDateString() ? timeOf(end) : dateTimeOf(end);
  return `Available after ${when}, ${MODE_GAP_HOURS} hours after the last ${after}.`;
}

// The class's save times, by what the card calls them. A finished session also moves lastMoodAt to its end,
// so a session comes first and wins the tie; a scan wins a tie with a mood.
const LAST_READINGS = [
  ["lastSessionAt", "Last class session"],
  ["lastScanAt", "Last class scan"],
  ["lastMoodAt", "Last class mood"],
];

// The line on a class card: whichever way the class was read last.
export function lastReadingLine(row) {
  const newest = LAST_READINGS.filter(([field]) => row[field])
    .reduce((best, entry) => (best && new Date(row[best[0]]) >= new Date(row[entry[0]]) ? best : entry), null);
  return newest ? `${newest[1]} ${dayOf(row[newest[0]])}` : "No readings yet";
}
