// The numbers of a class session report (plan 47, section 4). Pure, so the server's tests can import it.
// Samples are the server's ({ t, relaxed, neutral, tense, unsure, smiling }, oldest first). Shares are of
// the faces read ("couldn't tell" left out) and times stay in seconds of recorded time.
import { median } from "@/features/facecheck/engine/faceSignal";
import { moodShares, moodVerdict, readableCount } from "../engine/moodBands.js";

const COUNT_KEYS = ["relaxed", "neutral", "tense", "unsure", "smiling"];
// A most tense or most relaxed moment is only named from this share of the faces read.
const PEAK_MIN_PERCENT = 30;
// The first and last quarter must differ by this many points to count as a change.
const TREND_MIN_POINTS = 15;
const TREND_MIN_SAMPLES = 3;
// From this share of unread faces the report says how to read more of them.
const UNREAD_PERCENT = 30;

const pool = (samples) => Object.fromEntries(
  COUNT_KEYS.map((key) => [key, samples.reduce((sum, sample) => sum + sample[key], 0)]),
);
const percentOf = (count, whole) => (whole ? Math.round((count * 100) / whole) : null);
const inTen = (count, whole) => Math.round((count * 10) / whole);

// One chart point covers this long, so that no timeline has more than 60 points.
export function bucketSeconds(seconds) {
  if (seconds <= 60 * 60) return 60;
  return seconds <= 120 * 60 ? 120 : 180;
}

// The three chart series over `seconds` of recording: [{ t, value, read, unsure }] with `t` the bucket's
// start and `value` a percentage, null where no face was read (a gap in the line).
export function timeline(samples, seconds) {
  const size = bucketSeconds(seconds);
  const buckets = Array.from({ length: Math.max(1, Math.ceil(seconds / size)) }, () => []);
  samples.forEach((sample) => buckets[Math.min(Math.floor(sample.t / size), buckets.length - 1)].push(sample));
  const pooled = buckets.map((bucket, i) => ({ t: i * size, counts: pool(bucket) }));
  const series = (band) => pooled.map(({ t, counts }) => {
    const read = readableCount(counts);
    return { t, value: percentOf(counts[band], read), read, unsure: counts.unsure };
  });
  return { relaxed: series("relaxed"), tense: series("tense"), smiling: series("smiling") };
}

// The sample where `band` was the biggest share of the faces read (the earliest on a tie), as
// { t, count, read }; null when that share is under `minPercent` or no face was ever in the band.
function peak(samples, band, minPercent = 0) {
  const share = (sample) => sample[band] / readableCount(sample);
  const best = samples.reduce((top, sample) => (top && share(top) >= share(sample) ? top : sample), null);
  if (!best?.[band] || best[band] * 100 < minPercent * readableCount(best)) return null;
  return { t: best.t, count: best[band], read: readableCount(best) };
}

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

// First quarter against last quarter: { band, start, end } (faces in 10) for tense, else relaxed, when
// it moved enough; { band: null } when neither did; null when the session is too short to compare.
function changeOver(read) {
  const size = Math.floor(read.length / 4);
  if (size < TREND_MIN_SAMPLES) return null;
  const start = pool(read.slice(0, size));
  const end = pool(read.slice(-size));
  const { band } = bandChange(start, end);
  if (!band) return { band: null };
  return { band, start: inTen(start[band], readableCount(start)), end: inTen(end[band], readableCount(end)) };
}

// While recording: the last minute against about CHANGE_MINUTES earlier, so a teacher sees a turn as it
// happens. Keep this many seconds of readings for it.
export const CHANGE_MINUTES = 5;
export const CHANGE_KEEP_SECONDS = (CHANGE_MINUTES + 1) * 60;
const RECENT_SECONDS = 60;
const RECENT_MIN_SAMPLES = 2;

// `samples` oldest first, ending with the latest reading. { band, direction } or { band: null } as
// bandChange, or null until both stretches have at least RECENT_MIN_SAMPLES readings with a face read.
export function recentChange(samples) {
  const now = samples.at(-1)?.t;
  if (now === undefined) return null;
  const read = samples.filter((sample) => readableCount(sample) > 0);
  const recent = read.filter((sample) => sample.t > now - RECENT_SECONDS);
  const earlier = read.filter((sample) => sample.t <= now - (CHANGE_MINUTES - 1) * 60
    && sample.t > now - CHANGE_KEEP_SECONDS);
  if (recent.length < RECENT_MIN_SAMPLES || earlier.length < RECENT_MIN_SAMPLES) return null;
  return bandChange(pool(earlier), pool(recent));
}

// { percent, t }: `t` is null when the only smiles were in readings with very few faces.
function smilesIn(read, crowded) {
  const counts = pool(read);
  if (!counts.smiling) return null;
  return {
    percent: Math.max(1, percentOf(counts.smiling, readableCount(counts))),
    t: peak(crowded, "smiling")?.t ?? null,
  };
}

function facesInView(samples) {
  const faces = samples.map((sample) => readableCount(sample) + sample.unsure);
  const most = Math.max(0, ...faces);
  return most ? { usual: Math.round(median(faces)), least: Math.min(...faces), most } : null;
}

function unreadIn(samples) {
  const counts = pool(samples);
  const faces = readableCount(counts) + counts.unsure;
  return faces && counts.unsure * 100 >= UNREAD_PERCENT * faces ? { unsure: counts.unsure, faces } : null;
}

function coverageOf(samples) {
  if (!samples.length) return null;
  const gaps = samples.slice(1).map((sample, i) => sample.t - samples[i].t);
  return { count: samples.length, everySeconds: gaps.length ? Math.round(median(gaps)) : null };
}

// What the summary lines say, each null when its line doesn't apply.
export function sessionSummary(samples) {
  const read = samples.filter((sample) => readableCount(sample) > 0);
  const usualRead = read.length ? median(read.map(readableCount)) : 0;
  // Readings with far fewer faces than usual can't be "the most": one lone face isn't the class.
  const crowded = read.filter((sample) => readableCount(sample) * 2 >= usualRead);
  return {
    typicalTense: read.length
      ? Math.round(median(read.map((sample) => inTen(sample.tense, readableCount(sample)))))
      : null,
    mostTense: peak(crowded, "tense", PEAK_MIN_PERCENT),
    mostRelaxed: peak(crowded, "relaxed", PEAK_MIN_PERCENT),
    change: changeOver(read),
    smiles: smilesIn(read, crowded),
    facesInView: facesInView(samples),
    unread: unreadIn(samples),
    coverage: coverageOf(samples),
  };
}

// The verdict and tiles from a session's totals (every reading added up).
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
