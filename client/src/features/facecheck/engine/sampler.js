import { FRAME_MS, MIN_LUMA, isTooSlow, liveHint, summarize } from "./faceSignal";

// Last second or so of samples, for the live hint.
const HINT_WINDOW = 10;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Reads the playing <video> about every FRAME_MS for durationMs. Each sample stays in memory and
// is reduced to numbers by summarize(); nothing is kept or sent from here.
//   detect     the detector's function (frame -> face or null)
//   readLuma   frame -> brightness
//   signal     AbortSignal: stops between frames and throws its reason
//   onFrame    ({ progress, hint, sample }) after every frame, for the UI and /dev/face
// Resolves to summarize()'s { reading } or { failure }, or { failure: "too-slow" } early.
export async function sampleFace({ video, detect, readLuma, durationMs, signal, onFrame }) {
  const samples = [];
  // The first inference compiles the model's shaders and can take seconds on a phone. It runs before
  // the clock starts, so that warm-up isn't counted as a slow device.
  await detect(video);
  signal.throwIfAborted();
  const startedAt = performance.now();
  for (;;) {
    signal.throwIfAborted();
    const frameStart = performance.now();
    const at = frameStart - startedAt;
    if (at >= durationMs) break;

    const luma = readLuma(video);
    // Skip the model in the dark: there is nothing for it to find, and it saves a slow phone.
    const face = luma >= MIN_LUMA ? await detect(video) : null;
    signal.throwIfAborted();
    const sample = { at, luma, face };
    samples.push(sample);
    onFrame?.({ progress: at / durationMs, hint: liveHint(samples.slice(-HINT_WINDOW)), sample });

    if (isTooSlow(samples.length, performance.now() - startedAt)) return { failure: "too-slow" };
    await wait(Math.max(0, FRAME_MS - (performance.now() - frameStart)));
  }
  return summarize(samples, performance.now() - startedAt);
}
