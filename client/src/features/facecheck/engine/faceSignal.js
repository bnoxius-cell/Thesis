// Turns the face check's per-frame samples into one reading, and a reading into a comparison with
// the student's own usual. Pure, so the server's tests can import it.
//
// A sample is { at, luma, face }: `at` is ms since sampling began, `luma` the frame's mean
// brightness (0-255), and `face` is null when no face was found, else
// { expressions, eyeOpenness } (face-api.js expression probabilities and the eye aspect ratio).
//
// The tension number is our own estimate of how tense the face looked, not a validated measure and
// not a diagnosis. Every tuning number below is a first guess to adjust on /dev/face.

// Sent with every reading; must be one of the server's FACE_MODEL_VERSIONS.
export const FACE_MODEL_VERSION = "face-api-v1";

export const CHECK_MS = 20_000;
// About 10 samples a second; a device that can't manage MIN_FPS stops early. The floor is low so slow
// laptops and phones still get a reading (20 s at 1.5 a second is 30 frames).
export const FRAME_MS = 100;
export const MIN_FPS = 1.5;
// Below this, blinks fall between frames, so the reading's tension comes from expression alone.
export const BLINK_MIN_FPS = 4;
const SLOW_CHECK_AFTER_MS = 6000;
// Mean brightness below this is too dark to read a face (a covered camera is near 0).
export const MIN_LUMA = 40;
// Share of frames that must have a face in enough light, or no reading is made.
export const MIN_QUALITY = 0.7;

// Expression weights toward tension. Happy and neutral count as relaxed; surprise is ambiguous.
const EXPRESSION_WEIGHTS = Object.freeze({
  angry: 1, disgusted: 1, fearful: 1, sad: 0.8, surprised: 0.3, neutral: 0, happy: 0,
});

// A faster blink rate has been linked to strain (Giannakakis et al., 2017). People blink about
// 15 times a minute at rest; at 35 or more the blink part of the estimate is full.
const RESTING_BLINKS = 15;
const HIGH_BLINKS = 35;
const BLINK_SHARE = 0.25;
const MAX_BLINKS = 80;

// A blink: the eye closes below this share of its usual openness and reopens above the second.
const BLINK_CLOSED = 0.75;
const BLINK_OPEN = 0.88;
const LONGEST_BLINK_MS = 1000;

// Points either side of the median that still count as "about your usual". Readings run from about
// 0 (relaxed or smiling) to 60+ (a clear frown); 10 is about a sixth of that span.
export const USUAL_BAND = 10;
export const READINGS_FOR_USUAL = 3;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const round = (value, places) => Math.round(value * 10 ** places) / 10 ** places;

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// 0 (relaxed) to 1 (tense) for one frame's expression probabilities.
export function expressionTension(expressions) {
  const weighted = Object.entries(EXPRESSION_WEIGHTS)
    .reduce((sum, [name, weight]) => sum + weight * (expressions?.[name] ?? 0), 0);
  return clamp(weighted, 0, 1);
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Eye aspect ratio of the six 68-point eye landmarks (Soukupova and Cech, 2016): about 0.3 open,
// near 0 shut. Null when the eye has no width.
export function eyeAspectRatio(eye) {
  const [p1, p2, p3, p4, p5, p6] = eye;
  const width = distance(p1, p4);
  return width > 0 ? (distance(p2, p6) + distance(p3, p5)) / (2 * width) : null;
}

const isUsable = (sample) => sample.luma >= MIN_LUMA && sample.face !== null;

// Blinks in time order. The threshold follows this face's own median openness, since eye shape
// differs between people. Losing the face ends a closure without counting it, and so does a
// closure longer than a blink (looking down, eyes shut).
export function countBlinks(samples) {
  const openness = samples.filter(isUsable).map((sample) => sample.face.eyeOpenness).filter(Number.isFinite);
  if (openness.length === 0) return 0;
  const usual = median(openness);
  let blinks = 0;
  let closedAt = null;
  for (const sample of samples) {
    const value = isUsable(sample) ? sample.face.eyeOpenness : null;
    if (!Number.isFinite(value)) {
      closedAt = null;
    } else if (closedAt === null && value < usual * BLINK_CLOSED) {
      closedAt = sample.at;
    } else if (closedAt !== null && value > usual * BLINK_OPEN) {
      if (sample.at - closedAt <= LONGEST_BLINK_MS) blinks += 1;
      closedAt = null;
    }
  }
  return blinks;
}

// 0 at a resting blink rate, 1 at a high one.
export const blinkTension = (blinkPerMin) => clamp((blinkPerMin - RESTING_BLINKS) / (HIGH_BLINKS - RESTING_BLINKS), 0, 1);

// Too few samples a second, checked once a few seconds have passed.
export const isTooSlow = (sampleCount, elapsedMs) => (
  elapsedMs >= SLOW_CHECK_AFTER_MS && sampleCount / (elapsedMs / 1000) < MIN_FPS
);

// Why most frames couldn't be read: the light, or no face in view.
function unusableReason(samples) {
  const dark = samples.filter((sample) => sample.luma < MIN_LUMA).length;
  const noFace = samples.filter((sample) => sample.luma >= MIN_LUMA && sample.face === null).length;
  return dark >= noFace ? "too-dark" : "no-face";
}

// What the student can fix right now, from the last second or so of samples: null while there is
// nothing to go on yet, else "ok", "too-dark" or "no-face".
export function liveHint(recent) {
  if (recent.length === 0) return null;
  return recent.filter(isUsable).length / recent.length >= MIN_QUALITY ? "ok" : unusableReason(recent);
}

// The reading to save ({ tension, blinkPerMin, quality, modelVersion }: the POST body without a
// check-in link), or { failure } with "too-slow", "too-dark" or "no-face".
export function summarize(samples, elapsedMs) {
  if (elapsedMs <= 0 || samples.length / (elapsedMs / 1000) < MIN_FPS) return { failure: "too-slow" };
  const usable = samples.filter(isUsable);
  const quality = usable.length / samples.length;
  if (quality < MIN_QUALITY) return { failure: unusableReason(samples) };

  const faceMinutes = (elapsedMs * quality) / 60_000;
  const blinkPerMin = clamp(countBlinks(samples) / faceMinutes, 0, MAX_BLINKS);
  const expression = mean(usable.map((sample) => expressionTension(sample.face.expressions)));
  const blinkShare = samples.length / (elapsedMs / 1000) >= BLINK_MIN_FPS ? BLINK_SHARE : 0;
  const tension = (1 - blinkShare) * expression + blinkShare * blinkTension(blinkPerMin);
  return {
    reading: {
      tension: clamp(Math.round(tension * 100), 0, 100),
      blinkPerMin: round(blinkPerMin, 1),
      quality: round(quality, 2),
      modelVersion: FACE_MODEL_VERSION,
    },
  };
}

// This reading against the median of earlier ones (each { tension }, any order). Returns
// { kind: "learning", needed } until there are enough, else { kind, usual, difference } with kind
// "usual", "more-tense" or "more-relaxed".
export function compareToUsual(reading, previous = []) {
  const earlier = previous.map((item) => item?.tension).filter(Number.isFinite);
  if (earlier.length < READINGS_FOR_USUAL) return { kind: "learning", needed: READINGS_FOR_USUAL - earlier.length };
  const usual = median(earlier);
  const difference = reading.tension - usual;
  let kind = "usual";
  if (difference > USUAL_BAND) kind = "more-tense";
  else if (difference < -USUAL_BAND) kind = "more-relaxed";
  return { kind, usual, difference };
}
