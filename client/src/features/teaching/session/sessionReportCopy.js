// Every word of the class session report, the class page's session rows and the delete confirms (plan 47,
// sections 1, 3 and 4; Figma 47-SE-6, 47-SE-7, 47-TC-2). Counts are "faces", never students. Emoji only sit
// next to their word, and the markup hides them from screen readers. Pure, so the server's tests can import it.
import { dateTimeOf, timeOf } from "../../../shared/lib/dates.js";
import { facesText } from "../copy.js";
import { moodVerdict } from "../engine/moodBands.js";
import { SESSION_BANDS } from "./sessionCopy.js";
import { pooledCounts } from "./sessionMaths.js";

export const HONESTY_TITLE = "What this can and can't tell";
export const HONESTY_TEXT = "An estimate from facial expression only. It can be wrong and isn't a stress level or a diagnosis. Relaxed means no sign of tension was seen, not that someone felt calm. Smiling is a smile, not happiness. Each reading counts the faces in view at that moment, so the same person is counted many times. Use it to decide whether to check in with the class, never to grade or single anyone out.";
export const STILL_RECORDING = "This session is still recording. The report appears when it stops.";
export const VIDEO_KEPT = "Kept in this browser on this device. StressCare never receives it.";
export const SEEK_HINT = "Select a chart point to jump there.";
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

// "10:05 AM to 11:32 AM · 1 h 27 min recorded"; only the start while it's still recording.
export function reportTimes({ startedAt, endedAt, seconds }) {
  if (!endedAt) return `Started ${timeOf(startedAt)}`;
  return `${timeOf(startedAt)} to ${timeOf(endedAt)} · ${durationText(seconds)} recorded`;
}

// The headline for a whole session (pooled verdict) as { emoji, text }.
export function sessionVerdict(totals) {
  const verdict = moodVerdict(totals);
  if (!verdict) return { emoji: SESSION_BANDS.unsure[0], text: "No face could be read" };
  const [emoji, word] = SESSION_BANDS[verdict];
  return { emoji, text: verdict === "mixed" ? "A mixed session" : `Mostly ${word.toLowerCase()}` };
}

export const unreadLine = (count) => (count === 1 ? "1 reading couldn't be read" : `${count} readings couldn't be read`);

export const TILE_BANDS = ["relaxed", "neutral", "tense", "smiling"];

// The tiles' values as [{ band, value }] in TILE_BANDS order; a dash when no face was read.
export function tileValues(totals) {
  const { shares, smilingPercent } = pooledCounts(totals);
  const percents = Object.fromEntries(shares.map(({ band, percent }) => [band, percent]));
  percents.smiling = smilingPercent;
  return TILE_BANDS.map((band) => ({ band, value: percents[band] == null ? "–" : `${percents[band]}%` }));
}

export const TIMELINE_SERIES = [
  { key: "relaxed", label: "Looked relaxed (%)", tone: "good", height: 96 },
  { key: "tense", label: "Looked tense (%)", tone: "accent", height: 96 },
  { key: "smiling", label: "Smiling (%)", tone: "violet", height: 80 },
];

// sessionMaths.js timeline() points as chart points: clock times from the start of the recording.
export function chartPoints(series, startedAt) {
  const start = new Date(startedAt).getTime();
  return series.map(({ t, value, read, unsure }) => {
    const time = timeOf(start + t * 1000);
    return {
      t,
      value,
      title: time,
      label: time.replace(/\s?[AP]M$/, ""),
      emptyText: "No face read",
      details: [{ label: "Faces read", value: read }, { label: "Couldn't tell", value: unsure }],
    };
  });
}

function typicalLine(typical) {
  if (typical === null) return null;
  if (!typical) return "Most of the time, no faces read looked tense.";
  return `Most of the time, about ${typical} of 10 faces read looked tense.`;
}

function trendLine(change) {
  if (!change) return null;
  if (!change.band) return "Faces looked about the same from start to end.";
  const word = change.end > change.start ? "more" : "less";
  return `Faces looked ${word} ${change.band} toward the end (about ${change.start} in 10 at the start, ${change.end} in 10 at the end).`;
}

function unreadShareLine(unread) {
  if (!unread) return null;
  const { unsure, faces } = unread;
  const share = unsure * 2 > faces ? "Most faces" : `1 in ${Math.round(faces / unsure)} faces`;
  return `${share} couldn't be read. Put the camera closer to the class or add light.`;
}

// "What stood out": sessionMaths.js sessionSummary() as the lines that apply, in order.
export function summaryLines(summary, startedAt) {
  const start = new Date(startedAt).getTime();
  const at = (t) => timeOf(start + t * 1000);
  const { typicalTense, mostTense, mostRelaxed, change, smiles, facesInView, unread, coverage } = summary;
  const peakLine = (peak, band) =>
    peak && `At ${at(peak.t)}, ${peak.count} of ${facesText(peak.read)} read looked ${band}, the most this session.`;
  const range = facesInView && facesInView.least !== facesInView.most
    ? ` (from ${facesInView.least} to ${facesInView.most})`
    : "";
  let read = null;
  if (coverage) {
    read = coverage.everySeconds === null
      ? "Read once."
      : `Read ${coverage.count} times, about every ${coverage.everySeconds} seconds.`;
  }
  return [
    typicalLine(typicalTense),
    peakLine(mostTense, "tense"),
    peakLine(mostRelaxed, "relaxed"),
    trendLine(change),
    smiles && `Smiles were seen in ${smiles.percent}% of faces read${smiles.t === null ? "" : `, most around ${at(smiles.t)}`}.`,
    facesInView && `Usually ${facesText(facesInView.usual)} in view${range}.`,
    unreadShareLine(unread),
    read,
  ].filter(Boolean);
}

// What stands in the video panel when there's no player. No status yet: still looking.
export function videoLine(status, device) {
  const lines = {
    none: "Recorded without video.",
    deleted: "Video deleted.",
    missing: "That browser no longer has the video.",
    elsewhere: `The video is only on ${device}, the device it was recorded on.`,
    unavailable: "The video can't be opened right now. Reload the page to try again.",
  };
  return lines[status] ?? "Loading the video...";
}

// A class page row: { title, emoji (only for an ended session), meta }. `here` is whether this browser
// recorded it.
export function sessionRow({ state, startedAt, seconds, totals, video }, here) {
  if (state === "recording") {
    const on = video ? ` on ${video.device}` : "";
    return { title: "Recording now", meta: `Started ${timeOf(startedAt)}${on}` };
  }
  const { emoji, text } = sessionVerdict(totals);
  let where = "No video";
  if (video?.state === "onDevice") where = here ? "Video on this device" : `Video on ${video.device}`;
  return { title: `${dateTimeOf(startedAt)} · ${durationText(seconds)}`, emoji, meta: `${text} · ${where}` };
}

export const DELETE_VIDEO = { title: "Delete this video?", body: "The report stays. This can't be undone.", confirm: "Delete video" };

// The report confirm as { body, note (or null) }. `here` is whether this browser holds the video.
export function deleteReportText({ video }, here) {
  const lead = "The counts and your note are deleted.";
  if (video?.state !== "onDevice") return { body: `${lead} This can't be undone.`, note: null };
  if (here) return { body: `${lead} The video is deleted too. This can't be undone.`, note: null };
  return {
    body: `${lead} This can't be undone.`,
    note: `The video on ${video.device} is deleted the next time you open StressCare there.`,
  };
}
