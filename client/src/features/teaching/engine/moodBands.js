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

// "Couldn't tell" faces don't count as read.
export const readableCount = ({ relaxed, neutral, tense }) => relaxed + neutral + tense;

// The headline over the totals: how the one face looked, or the group's mood. Null when nothing was read.
export function moodSummary(counts) {
  const readable = readableCount(counts);
  if (!readable) return null;
  const top = ["relaxed", "neutral", "tense"].reduce((best, band) => (counts[band] > counts[best] ? band : best));
  if (readable === 1) {
    const only = counts.unsure ? "The one face that could be read" : "This face";
    return `${only} looked ${top}.`;
  }
  return counts[top] * 2 > readable ? `Overall, the group looked mostly ${top}.` : "Overall, the group's mood was mixed.";
}
