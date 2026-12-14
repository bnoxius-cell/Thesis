// The numbers of a class session (plan 51, section 2). Pure, so the server's tests can import it. Samples
// are the server's ({ t, relaxed, neutral, tense, unsure, smiling }, one per photo, oldest first). Shares are
// of the faces read ("couldn't tell" left out).
import { median } from "@/features/facecheck/engine/faceSignal";
import { moodShares, moodVerdict, readableCount } from "../engine/moodBands.js";

const COUNT_KEYS = ["relaxed", "neutral", "tense", "unsure", "smiling"];
// The most tense photo is only named from this share of the faces read.
const PEAK_MIN_PERCENT = 30;
// Two photos must differ by this many points to count as a change.
const TREND_MIN_POINTS = 15;
// From this share of unread faces the report says how to read more of them.
const UNREAD_PERCENT = 30;
// A photo taken this much later than the interval still counts as on time.
const LATE_SLACK_SECONDS = 15;

const pool = (samples) => Object.fromEntries(
  COUNT_KEYS.map((key) => [key, samples.reduce((sum, sample) => sum + sample[key], 0)]),
);
const percentOf = (count, whole) => (whole ? Math.round((count * 100) / whole) : null);
const inTen = (count, whole) => Math.round((count * 10) / whole);

// Which of tense, then relaxed, moved by TREND_MIN_POINTS or more from `before` to `after` (pooled counts):
// { band, direction: "more" | "less" }, or { band: null } when neither did.
function bandChange(before, after) {
  const beforeRead = readableCount(before);
  const afterRead = readableCount(after);
  // Cross-multiplied, so a difference of exactly TREND_MIN_POINTS isn't lost to rounding.
  const moved = (key) => (after[key] * beforeRead - before[key] * afterRead) * 100;
  const band = ["tense", "relaxed"].find((key) => Math.abs(moved(key)) >= TREND_MIN_POINTS * beforeRead * afterRead);
  return band ? { band, direction: moved(band) > 0 ? "more" : "less" } : { band: null };
}

// While the camera is on: the latest photo against the one before, as bandChange; null when there isn't a
// pair with a face read in both.
export function photoChange(previous, latest) {
  if (!previous || !readableCount(previous) || !readableCount(latest)) return null;
  return bandChange(previous, latest);
}

// The first photo with a face read against the last: bandChange's band plus faces in 10 (`start`, `end`).
// With no change, `everyPhoto` says whether the photos between agree. Null with fewer than two photos.
function changeAcross(read) {
  if (read.length < 2) return null;
  const first = read[0];
  const last = read.at(-1);
  const { band } = bandChange(first, last);
  if (!band) return { band: null, everyPhoto: read.every((sample) => !bandChange(first, sample).band) };
  return { band, start: inTen(first[band], readableCount(first)), end: inTen(last[band], readableCount(last)) };
}

// The one photo with the biggest share of tense faces, as { number, t, count, read }; null on a tie, under
// PEAK_MIN_PERCENT, or with fewer than two photos. A photo with far fewer faces than usual can't be it: one
// lone face isn't the class.
function mostTenseOf(samples, read) {
  if (read.length < 2) return null;
  const usualRead = median(read.map(readableCount));
  const share = (sample) => sample.tense / readableCount(sample);
  const crowded = read.filter((sample) => readableCount(sample) * 2 >= usualRead);
  const top = Math.max(...crowded.map(share));
  const [best, tied] = crowded.filter((sample) => share(sample) === top);
  if (tied || best.tense * 100 < PEAK_MIN_PERCENT * readableCount(best)) return null;
  return { number: samples.indexOf(best) + 1, t: best.t, count: best.tense, read: readableCount(best) };
}

function smilesIn(samples) {
  const counts = pool(samples);
  return counts.smiling ? Math.max(1, percentOf(counts.smiling, readableCount(counts))) : null;
}

function facesInView(samples) {
  const faces = samples.map((sample) => readableCount(sample) + sample.unsure);
  const most = Math.max(0, ...faces);
  return most ? { least: Math.min(...faces), most } : null;
}

function unreadIn(samples) {
  const counts = pool(samples);
  const faces = readableCount(counts) + counts.unsure;
  return faces && counts.unsure * 100 >= UNREAD_PERCENT * faces ? { unsure: counts.unsure, faces } : null;
}

// { count, apart }: `apart` is the interval, or null with one photo or when one came late (off screen, or no
// face to read).
function coverageOf(samples, intervalSeconds) {
  if (!samples.length) return null;
  const onTime = samples.slice(1)
    .every((sample, i) => sample.t - samples[i].t <= intervalSeconds + LATE_SLACK_SECONDS);
  return { count: samples.length, apart: samples.length > 1 && onTime ? intervalSeconds : null };
}

// What the report's "What stood out" lines say, each null when its line doesn't apply.
export function photoSummary(samples, intervalSeconds) {
  const read = samples.filter((sample) => readableCount(sample) > 0);
  return {
    change: changeAcross(read),
    mostTense: mostTenseOf(samples, read),
    smiles: smilesIn(read),
    facesInView: facesInView(samples),
    unread: unreadIn(samples),
    coverage: coverageOf(samples, intervalSeconds),
  };
}

// The verdict and tiles from a session's totals (every photo added up).
export function pooledCounts(totals) {
  const read = readableCount(totals);
  return {
    read,
    unsure: totals.unsure,
    verdict: moodVerdict(totals),
    shares: moodShares(totals),
    smilingPercent: percentOf(totals.smiling, read),
  };
}
