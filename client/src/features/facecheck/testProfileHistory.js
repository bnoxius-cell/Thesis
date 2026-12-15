import { expressionTension, MIN_LUMA, USUAL_BAND } from "./engine/faceSignal";

export async function readSnapshot(frame, detect, readLuma) {
  if (readLuma(frame) < MIN_LUMA) return { failure: "too-dark" };
  const face = await detect(frame);
  if (!face) return { failure: "no-face" };
  return { reading: { tension: Math.round(100 * expressionTension(face.expressions)) } };
}

export function comparePair(first, second) {
  const change = second.tension - first.tension;
  if (change > USUAL_BAND) return "More tense";
  if (change < -USUAL_BAND) return "More relaxed";
  return "About the same";
}

export function createProfiles() {
  return { index: 0, histories: Array.from({ length: 12 }, () => []) };
}

export function advanceProfile({ index, histories }, reading, next) {
  const updated = histories.slice();
  if (reading && histories[index].length < 2) updated[index] = [...histories[index], { tension: reading.tension }];
  return { index: next ? (index + 1) % histories.length : index, histories: updated };
}
