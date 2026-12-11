// Every word of the class session recording flow (plan 47, sections 1 and 2.1; Figma 47-SE-1 to 47-SE-5).
// Counts are always "faces", never students. Emoji only sit next to their word, and the markup hides them
// from screen readers. Pure, so the server's tests can import it (relative imports for the same reason).
import { facesText } from "../copy.js";
import { moodVerdict, readableCount } from "../engine/moodBands.js";
import { bytesPerMinute } from "./sessionRules.js";

// [emoji, word] for each way a face can look, and for a room with no clear majority.
export const SESSION_BANDS = {
  relaxed: ["😌", "Relaxed"],
  neutral: ["😐", "Neutral"],
  tense: ["😟", "Tense"],
  smiling: ["🙂", "Smiling"],
  unsure: ["❔", "Couldn't tell"],
  mixed: ["🔀", "Mixed"],
};

// Asked before every recording and never remembered. Keep SESSION_NOTICE_VERSION (sessionRules.js) in step.
export const SESSION_NOTICE_POINTS = [
  "I told the class I'm recording video of them now, and why.",
  "Anyone who doesn't want to be recorded is out of view.",
  "Everyone in view is 18 or older.",
];
export const START_LABEL = "My class knows. Start recording";
export const START_WITHOUT_VIDEO_LABEL = "My class knows. Start without video";
export const VIDEO_STAYS = "The video stays in this browser on this device. StressCare never receives it.";
export const MAY_CLEAR = "This browser may clear videos if the device runs low on space.";
export const SAFARI_LINE = "Safari may delete videos if you don't open StressCare for 7 days.";
export const NOTE_LABEL = "Note (optional)";
export const NOTE_PLACEHOLDER = "For example: lecture on networking";
export const NOTE_HINT = "Only you see this note. Don't write students' names.";

// Why a session starts without video, shown in place of the room line.
export const NO_VIDEO_REASONS = {
  space: "This device doesn't have room for 30 minutes of video. The counts and report still work.",
  noVideo: "This browser can't record video here. The counts and report still work.",
};

export const STARTING_LINE = "Opening the camera and loading the face reader…";
export const PREVIEW_LABEL = "Live camera";
export const KEEP_ON_SCREEN = "Keep StressCare on screen while you record.";
export const FIRST_READING = "The first reading comes in a moment.";
export const PAUSED_LINE = "Paused while StressCare isn't on screen.";
export const SAVING_LINE = "Saving the last readings and your video. Keep this page open.";
export const STOP_CONFIRM = {
  title: "Stop recording?",
  body: "What was recorded so far is saved and the report opens.",
  confirm: "Stop recording",
  cancel: "Keep recording",
};

// Why a recording didn't start or stopped early: [title, body, button]. `gap` and `already` take the
// server's own message as the body. The button's job is in SessionFlow.
export const SESSION_FAILURES = {
  denied: ["Camera is blocked", "Allow the camera for this site in your browser settings, then try again.", "Try again"],
  "no-camera": ["No camera found", "This device has no camera StressCare can use.", "Back to class"],
  "camera-busy": ["Camera is busy", "Another app is using it. Close that app, then try again.", "Try again"],
  "camera-failed": ["The camera couldn't start", "Try again. If it keeps happening, restart the browser.", "Try again"],
  engine: ["The face reader didn't load", "Check your connection and try again. Nothing was recorded.", "Try again"],
  noVideo: ["This browser can't record video", "You can still run a session. Only the counts and report are kept.", "Start without video"],
  gap: ["Too soon after a class scan", undefined, "Back to class"],
  already: ["A recording is already running", undefined, "Back to class"],
  ended: ["Recording stopped", "This recording stopped because the page was away too long. What was read so far is saved.", "Open report"],
  away: ["Recording stopped", "StressCare was off screen too long, or the camera turned off while it was, so the recording stopped. What was read so far is saved.", "Open report"],
  cameraLost: ["Recording stopped", "The camera stopped, so the recording did too. What was read so far is saved.", "Open report"],
  nothingRead: ["Nothing was saved", "No faces were read before the recording stopped, so there's no report.", "Back to class"],
  gone: ["Nothing was saved", "This class or session no longer exists.", "Back to class"],
  saveFailed: ["Not saved yet", "StressCare couldn't be reached. The readings stay on this device and are sent the next time you open the class.", "Try again"],
};

// The nothingRead body after a recording that ran over a minute, so the teacher knows that time is gone.
// undefined for a shorter one, which keeps the usual body.
export const nothingReadMessage = (seconds) => (seconds > 60
  ? "No faces could be read in this recording, so no report or video was kept."
  : undefined);

// The page heading over a failure: a start that didn't happen, or a recording that ended early.
const STOPPED_KINDS = new Set(["ended", "away", "cameraLost", "nothingRead", "gone", "saveFailed"]);
export const failureHeading = (kind) => (STOPPED_KINDS.has(kind) ? "Recording stopped" : "Couldn't record");

// The video can stop while the readings go on.
export const videoStoppedLine = (time) => `Space ran out on this device. The video stopped at ${time}; the report keeps going.`;
export const VIDEO_NOT_KEPT = "This browser couldn't keep the video, so this session runs without it. The report still works.";

const MB_PER_HOUR = Math.round((bytesPerMinute() * 60) / 1e7) * 10;

// "About 340 MB an hour. Room for about 6 hours here. Use your own device." `minutes` is null when the
// browser doesn't say how much room it has.
export function roomLine(minutes) {
  const parts = [`About ${MB_PER_HOUR} MB an hour.`];
  if (minutes !== null) {
    const hours = Math.floor(minutes / 60);
    let room = `about ${minutes} minutes`;
    if (hours === 1) room = "about 1 hour";
    if (hours > 1) room = `about ${hours} hours`;
    parts.push(`Room for ${room} here.`);
  }
  parts.push("Use your own device.");
  return parts.join(" ");
}

// "12:48", or "1:02:05" past an hour.
export function clockText(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

// ---- The live mood panel while recording: the latest reading, totals only. ----

export const LIVE_EYEBROW = "Right now";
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

// How long ago the latest reading was taken, in recorded seconds.
export function agoLine(seconds) {
  if (seconds < 5) return "Read just now";
  if (seconds < 60) return `Read ${seconds} seconds ago`;
  const minutes = Math.floor(seconds / 60);
  return `Read ${minutes === 1 ? "1 minute" : `${minutes} minutes`} ago`;
}

// sessionReport.js recentChange's answer as a line, or null when there isn't enough to compare yet.
export function changeLine(change, minutes) {
  if (!change) return null;
  const ago = `than ${minutes} minutes ago`;
  if (!change.band) return `About the same as ${minutes} minutes ago.`;
  return `${change.direction === "more" ? "More" : "Fewer"} faces looked ${change.band} ${ago}.`;
}
