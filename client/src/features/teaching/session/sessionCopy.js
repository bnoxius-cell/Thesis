// Every word of the class session photo flow (plan 51, section 5.1). Counts are always "faces", never
// students. Emoji only sit next to their word, and the markup hides them from screen readers. Pure, so the
// server's tests can import it (relative imports for the same reason).
import { facesText } from "../copy.js";
import { moodVerdict, readableCount } from "../engine/moodBands.js";
import { MAX_PHOTOS, intervalLabel } from "./sessionRules.js";

// [emoji, word] for each way a face can look, and for a room with no clear majority.
export const SESSION_BANDS = {
  relaxed: ["😌", "Relaxed"],
  neutral: ["😐", "Neutral"],
  tense: ["😟", "Tense"],
  smiling: ["🙂", "Smiling"],
  unsure: ["❔", "Couldn't tell"],
  mixed: ["🔀", "Mixed"],
};

// Asked before every session and never remembered. Keep SESSION_NOTICE_VERSION (sessionRules.js) in step.
export const SESSION_NOTICE_POINTS = [
  "I told the class I'm taking up to 3 photos of them, how often, and that the photos are kept for 30 days.",
  "Anyone who doesn't want to be in the photos is out of view.",
  "Everyone in view is 18 or older.",
];
export const START_LABEL = "My class knows. Turn on the camera";
export const INTERVAL_LABEL = "Take a photo every";
export const photosLine = (intervalSeconds) =>
  `The first photo is taken as soon as the camera is ready, then one every ${intervalLabel(intervalSeconds)}, up to ${MAX_PHOTOS}. Faces are read on this device. Each photo is saved with its counts for 30 days, and only you can open it.`;
export const NOTE_LABEL = "Note (optional)";
export const NOTE_PLACEHOLDER = "For example: lecture on networking";
export const NOTE_HINT = "Only you see this note. Don't write students' names.";

export const STARTING_LINE = "Opening the camera and loading the face reader…";
export const PREVIEW_LABEL = "Live camera";
export const KEEP_ON_SCREEN = "Keep StressCare on screen while the camera is on.";
export const FIRST_PHOTO = "The first photo comes in a moment.";
export const PAUSED_LINE = "Paused while StressCare isn't on screen. No photos are taken.";
export const SAVING_LINE = "Saving your photos. Keep this page open.";
export const STOP_LABEL = "Stop camera";
export const STOP_CONFIRM = {
  title: "Stop the camera?",
  body: "Your photos so far are kept and the report opens.",
  confirm: STOP_LABEL,
  cancel: "Keep the camera on",
};

// "StressCare couldn't be reached, so 2 photos aren't saved yet. ..." With no photo waiting it's the
// session itself that couldn't be ended.
export function saveFailedLine(waiting) {
  let what = "the session isn't";
  if (waiting === 1) what = "1 photo isn't";
  if (waiting > 1) what = `${waiting} photos aren't`;
  return `StressCare couldn't be reached, so ${what} saved yet. Keep this page open and try again.`;
}

// Why a session didn't start or stopped early: [title, body, button]. `gap` takes the server's own message
// as the body. The button's job is in SessionFlow.
export const SESSION_FAILURES = {
  denied: ["Camera is blocked", "Allow the camera for this site in your browser settings, then try again.", "Try again"],
  "no-camera": ["No camera found", "This device has no camera StressCare can use.", "Back to class"],
  "camera-busy": ["Camera is busy", "Another app is using it. Close that app, then try again.", "Try again"],
  "camera-failed": ["The camera couldn't start", "Try again. If it keeps happening, restart the browser.", "Try again"],
  engine: ["The face reader didn't load", "Check your connection and try again. No photo was taken.", "Try again"],
  gap: ["Too soon after a class scan", undefined, "Back to class"],
  ended: ["Session ended", "This session ended on the server. The photos already saved are kept.", "Open report"],
  away: ["Stopped while away", "StressCare was off screen too long, or the camera turned off while it was, so it stopped taking photos. The photos already saved are kept.", "Open report"],
  cameraLost: ["The camera was lost", "No more photos can be taken. The photos already saved are kept.", "Open report"],
  nothingRead: ["Nothing was saved", "No face could be read in any photo, so nothing was kept.", "Back to class"],
  gone: ["Nothing was saved", "This class or session no longer exists.", "Back to class"],
  saveFailed: ["Not saved yet", saveFailedLine(0), "Try again"],
};

// The page heading over a failure: a start that didn't happen, or a session that ended early.
const STOPPED_KINDS = new Set(["ended", "away", "cameraLost", "nothingRead", "gone", "saveFailed"]);
export const failureHeading = (kind) => (STOPPED_KINDS.has(kind) ? "Camera stopped" : "Couldn't start");

// "12:48", or "1:02:05" past an hour.
export function clockText(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

// The line under the preview as { text, next }: what happened to the photos, and when the next one is due
// (null when none is, or one is on its way). Only `text` is announced, so the countdown stays quiet.
// `photos` is photoQueue.js's list, `notRead` the `t` of a last photo no face could be read in, `nextT` and
// `seconds` the recorder's clock.
export function photoStatus({ photos, taking, notRead, nextT, seconds }) {
  const failed = photos.findIndex((photo) => photo.status === "failed");
  if (failed >= 0) return { text: `Photo ${failed + 1} couldn't be saved yet. Trying again.`, next: null };
  if (taking) return { text: `Taking photo ${photos.length + 1}…`, next: null };
  if (photos.at(-1)?.status === "sending") return { text: `Taking photo ${photos.length}…`, next: null };
  if (photos.length >= MAX_PHOTOS) {
    return { text: `All ${MAX_PHOTOS} photos kept. The camera stays on until you stop it.`, next: null };
  }
  const left = clockText(Math.max(0, (nextT ?? 0) - (seconds ?? 0)));
  if (notRead != null) {
    return { text: "No face could be read in that photo, so it wasn't kept.", next: `Next try in ${left}.` };
  }
  if (!photos.length) return { text: "No photo yet.", next: `Next try in ${left}.` };
  return { text: `Photo ${photos.length} of ${MAX_PHOTOS} kept.`, next: `Next in ${left}.` };
}

// ---- The live mood panel while the camera is on: the latest photo, totals only. ----

export const LIVE_EYEBROW = "Latest photo";
export const LIVE_DISCLAIMER = "An estimate from facial expression. It can be wrong and isn't a stress level.";

// The latest reading's headline as { emoji, text }: "😌" and "Most faces looked relaxed". Says so when no
// face could be read instead of giving a verdict.
export function liveVerdict(counts) {
  const readable = readableCount(counts);
  if (!readable) {
    const text = counts.unsure ? "No face could be read" : "No faces in view";
    return { emoji: SESSION_BANDS.unsure[0], text };
  }
  const verdict = moodVerdict(counts);
  const [emoji] = SESSION_BANDS[verdict];
  if (verdict === "mixed") return { emoji, text: "Faces looked mixed" };
  const look = SESSION_BANDS[verdict][1].toLowerCase();
  return { emoji, text: readable === 1 ? `The one face read looked ${look}` : `Most faces looked ${look}` };
}

const LIVE_COUNTS = ["relaxed", "neutral", "tense", "smiling", "unsure"];
// Each count with its emoji and word: [{ key, emoji, text: "14 relaxed" }], "couldn't tell" last.
export const liveCounts = (counts) => LIVE_COUNTS.map((key) => {
  const [emoji, word] = SESSION_BANDS[key];
  return { key, emoji, text: `${counts[key]} ${word.toLowerCase()}` };
});

// "16 faces in view, 14 read."
export function inViewLine(counts) {
  const readable = readableCount(counts);
  return `${facesText(readable + counts.unsure)} in view, ${readable} read.`;
}

// How long ago the latest photo was taken.
export function agoLine(seconds) {
  if (seconds < 5) return "Read just now";
  if (seconds < 60) return `Read ${seconds} seconds ago`;
  const minutes = Math.floor(seconds / 60);
  return `Read ${minutes === 1 ? "1 minute" : `${minutes} minutes`} ago`;
}

// sessionMaths.js photoChange's answer as a line, or null when there's nothing to compare.
export function changeLine(change) {
  if (!change) return null;
  if (!change.band) return "About the same as the photo before.";
  return `${change.direction === "more" ? "More" : "Fewer"} faces looked ${change.band} than in the photo before.`;
}
