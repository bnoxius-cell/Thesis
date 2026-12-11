// The bands of a class mood (plan 45, section 4.3), worked out on the teacher's device. The rules, edges
// and order are the named scan's (server/utils/classScan.js bandFor; a test keeps them equal). Pure.

export const MIN_READ_PX = 96;
export const MIN_DETECT = 0.6;
export const MAX_YAW = 30;
export const MIN_LUMA = 40;
export const MIN_TOP_EXPRESSION = 0.4;
// Relaxed below 20 on the tension scale, neutral 20 to 44, tense from 45.
export const RELAXED_BELOW = 20;
export const TENSE_FROM = 45;
// A face is smiling when "happy" is its strongest expression and at least this likely (plan 47).
export const SMILE_MIN = 0.5;

// The server's limits (server/utils/classMood.js). With fewer readable faces than MIN_READ_FACES nothing
// is shown or sent.
export const MIN_READ_FACES = 1;
export const MAX_MOOD_FACES = 100;
export const MOOD_ENGINE_VERSION = "face-api-1.7.15-mood-1";

// One face's numbers (scanMaths.js readingFor) -> "relaxed" | "neutral" | "tense" | "unsure".
export function bandFor({ tension, faceWidth, detectScore, yaw, luma, topExpressionProbability }) {
  const unsure = faceWidth < MIN_READ_PX
    || detectScore < MIN_DETECT
    || Math.abs(yaw) > MAX_YAW
    || luma < MIN_LUMA
    || topExpressionProbability < MIN_TOP_EXPRESSION;
  if (unsure) return "unsure";
  if (tension < RELAXED_BELOW) return "relaxed";
  return tension < TENSE_FROM ? "neutral" : "tense";
}

// How many faces fell in each band: the only thing that leaves a reading.
export function tallyMood(readings) {
  const counts = { relaxed: 0, neutral: 0, tense: 0, unsure: 0 };
  readings.forEach((reading) => {
    counts[bandFor(reading)] += 1;
  });
  return counts;
}

export function isSmiling(expressions) {
  const happy = expressions?.happy ?? 0;
  return happy >= SMILE_MIN && Object.values(expressions).every((probability) => probability <= happy);
}

// A class session's counts for one reading: the mood's four, plus the smiles among the faces read.
export function tallySession(readings) {
  const smiling = readings.filter((reading) => reading.smiling && bandFor(reading) !== "unsure").length;
  return { ...tallyMood(readings), smiling };
}

// "Couldn't tell" faces don't count as read.
export const readableCount = ({ relaxed, neutral, tense }) => relaxed + neutral + tense;

const READ_BANDS = ["relaxed", "neutral", "tense"];

// The band over half of the readable faces are in, "mixed" when none is, null when nothing was read.
export function moodVerdict(counts) {
  const readable = readableCount(counts);
  if (!readable) return null;
  return READ_BANDS.find((band) => counts[band] * 2 > readable) ?? "mixed";
}

// Each band's share of the readable faces in whole percent. The leftover points go to the largest
// remainders (earlier band on a tie), so the three always add to 100. Empty when nothing was read.
export function moodShares(counts) {
  const readable = readableCount(counts);
  if (!readable) return [];
  const shares = READ_BANDS.map((band) => ({
    band,
    count: counts[band],
    percent: Math.floor((counts[band] * 100) / readable),
    remainder: (counts[band] * 100) % readable,
  }));
  const leftover = 100 - shares.reduce((sum, { percent }) => sum + percent, 0);
  [...shares].sort((a, b) => b.remainder - a.remainder).slice(0, leftover).forEach((share) => {
    share.percent += 1;
  });
  return shares.map(({ band, count, percent }) => ({ band, count, percent }));
}
