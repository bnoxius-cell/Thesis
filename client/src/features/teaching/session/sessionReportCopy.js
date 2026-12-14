// Every word of the class session report, the class page's session rows and the delete confirms (plan 51,
// sections 2 and 5.2). Counts are "faces", never students. Emoji only sit next to their word, and the markup
// hides them from screen readers. A session without an `intervalSeconds` is from before photos, when
// sessions recorded video. Pure, so the server's tests can import it.
import { dateTimeOf, dayOf, timeOf } from "../../../shared/lib/dates.js";
import { facesText } from "../copy.js";
import { moodVerdict } from "../engine/moodBands.js";
import { SESSION_BANDS } from "./sessionCopy.js";
import { pooledCounts } from "./sessionMaths.js";
import { MAX_PHOTOS, PHOTO_DAYS, intervalLabel } from "./sessionRules.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export const isOldSession = ({ intervalSeconds }) => intervalSeconds === null;

export const HONESTY_TITLE = "What this can and can't tell";
const HONESTY_START = "An estimate from facial expression only. It can be wrong and isn't a stress level or a diagnosis. Relaxed means no sign of tension was seen, not that someone felt calm. Smiling is a smile, not happiness.";
const HONESTY_END = "Use it to decide whether to check in with the class, never to grade or single anyone out.";
export function honestyText(session) {
  const counted = isOldSession(session)
    ? "Each reading counts the faces in view at that moment, so the same person is counted many times."
    : "Each photo counts the faces in view at that moment, so the same person is counted in every photo.";
  return `${HONESTY_START} ${counted} ${HONESTY_END}`;
}
export const STILL_RUNNING = "This session is still running. The report appears when it ends. If the page that started it was closed, it ends on its own, or when you start a new session.";
export const OLD_SESSION_LINE = "Recorded as video before class sessions switched to photos, so only the overall counts are shown.";
export const NO_SESSIONS = "No class sessions yet. Start one from New reading.";

// "1 h 27 min", "52 min", "2 h".
export function durationText(seconds) {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return "under 1 min";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export const reportTitle = ({ startedAt }) =>
  `Class session, ${new Date(startedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;

// How long an ended session took, in seconds. An old session's `seconds` leaves its pauses out; a photo
// session's only reaches its last photo, so the clock times are used.
const lengthOf = (session) => (isOldSession(session)
  ? session.seconds
  : (new Date(session.endedAt) - new Date(session.startedAt)) / 1000);

// "10:05 AM to 10:31 AM · a photo every 5 min"; only the start while it's still running.
export function reportTimes(session) {
  const { startedAt, endedAt } = session;
  if (!endedAt) return `Started ${timeOf(startedAt)}`;
  const how = isOldSession(session)
    ? `${durationText(session.seconds)} recorded`
    : `a photo every ${intervalLabel(session.intervalSeconds)}`;
  return `${timeOf(startedAt)} to ${timeOf(endedAt)} · ${how}`;
}

// The headline for a whole session (pooled verdict) as { emoji, text }.
export function sessionVerdict(totals) {
  const verdict = moodVerdict(totals);
  if (!verdict) return { emoji: SESSION_BANDS.unsure[0], text: "No face could be read" };
  const [emoji, word] = SESSION_BANDS[verdict];
  return { emoji, text: verdict === "mixed" ? "A mixed session" : `Mostly ${word.toLowerCase()}` };
}

export const unreadLine = (count) => `${facesText(count)} couldn't be read`;

export const TILE_BANDS = ["relaxed", "neutral", "tense", "smiling"];

// The tiles' values as [{ band, value }] in TILE_BANDS order; a dash when no face was read.
export function tileValues(totals) {
  const { shares, smilingPercent } = pooledCounts(totals);
  const percents = Object.fromEntries(shares.map(({ band, percent }) => [band, percent]));
  percents.smiling = smilingPercent;
  return TILE_BANDS.map((band) => ({ band, value: percents[band] == null ? "–" : `${percents[band]}%` }));
}

const clockAt = (startedAt, t) => timeOf(new Date(startedAt).getTime() + t * 1000);

// "Photo 2 · 10:10 AM"
export const photoTitle = (number, { t }, startedAt) => `Photo ${number} · ${clockAt(startedAt, t)}`;

function changeLine(change) {
  if (!change) return null;
  if (!change.band) {
    return `Faces looked about the same in ${change.everyPhoto ? "every photo" : "the first and last photo"}.`;
  }
  const word = change.end > change.start ? "more" : "less";
  return `From the first photo to the last, faces looked ${word} ${change.band} (about ${change.start} in 10, then ${change.end} in 10).`;
}

function inViewRange(range) {
  if (!range) return null;
  const { least, most } = range;
  return least === most ? `${facesText(most)} in view in each photo.` : `From ${least} to ${most} faces in view.`;
}

function unreadShareLine(unread) {
  if (!unread) return null;
  const { unsure, faces } = unread;
  const share = unsure * 2 > faces ? "Most faces" : `1 in ${Math.round(faces / unsure)} faces`;
  return `${share} couldn't be read. Put the camera closer to the class or add light.`;
}

// "30 seconds", "1 minute", "5 minutes".
function spanText(seconds) {
  if (seconds < 60) return `${seconds} seconds`;
  return seconds === 60 ? "1 minute" : `${seconds / 60} minutes`;
}

function coverageLine(coverage) {
  if (!coverage) return null;
  const { count, apart } = coverage;
  if (count === 1) return "1 photo.";
  if (count < MAX_PHOTOS) return `${count} photos, stopped before the third.`;
  return apart === null ? `${count} photos.` : `${count} photos, ${spanText(apart)} apart.`;
}

// "What stood out": sessionMaths.js photoSummary() as the lines that apply, in order.
export function summaryLines(summary, startedAt) {
  const { change, mostTense, smiles, facesInView, unread, coverage } = summary;
  return [
    changeLine(change),
    mostTense && `Photo ${mostTense.number} (${clockAt(startedAt, mostTense.t)}) had the most faces looking tense: ${mostTense.count} of ${mostTense.read} read.`,
    smiles !== null && `Smiles were seen in ${smiles}% of faces read.`,
    inViewRange(facesInView),
    unreadShareLine(unread),
    coverageLine(coverage),
  ].filter(Boolean);
}

// Why a photo's row has no "View photo", or null when the photo is kept. The server doesn't say why one went,
// so after PHOTO_DAYS it's put down to its age.
export function photoGoneLine({ photoId, photoDeleted }, startedAt, now = Date.now()) {
  if (photoId) return null;
  if (!photoDeleted) return "No photo kept (files were off)";
  const expired = now >= new Date(startedAt).getTime() + PHOTO_DAYS * DAY_MS;
  return expired ? `Deleted after ${PHOTO_DAYS} days` : "Photo deleted";
}

export const keptLine = (photosKeptUntil) => `Photos kept until ${dayOf(photosKeptUntil)}. Only you can open them.`;
export const photoSubtitle = (number, photosKeptUntil) =>
  `Photo ${number} · kept until ${dayOf(photosKeptUntil)}. Only you can open it.`;

// A class page row: { title, emoji (only for an ended session), meta }.
export function sessionRow(session) {
  const { state, startedAt, totals, photoCount, photosKeptUntil } = session;
  if (state === "recording") return { title: "Running now", meta: `Started ${timeOf(startedAt)}` };
  const { emoji, text } = sessionVerdict(totals);
  let kept = "Older video session";
  if (!isOldSession(session)) {
    const photos = photoCount === 1 ? "1 photo" : `${photoCount} photos`;
    kept = photoCount ? `${photos} kept until ${dayOf(photosKeptUntil)}` : "no photo kept";
  }
  return { title: `${dateTimeOf(startedAt)} · ${durationText(lengthOf(session))}`, emoji, meta: `${text} · ${kept}` };
}

export const DELETE_PHOTO = {
  title: "Delete this photo?",
  body: "Its counts stay in the report. This can't be undone.",
  confirm: "Delete photo",
};

export const deleteReportText = (session) => (isOldSession(session)
  ? "The counts and your note are deleted. This can't be undone."
  : "The counts, your note and the photos are deleted. This can't be undone.");
