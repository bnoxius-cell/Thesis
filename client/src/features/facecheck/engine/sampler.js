import { FRAME_MS, MAX_CHECK_MS, MIN_LUMA, MIN_SAMPLES, liveHint, summarize } from "./faceSignal";

// Last second or so of samples, for the live hint.
const HINT_WINDOW = 10;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Reads the playing <video> about every FRAME_MS for durationMs, longer on a device too slow to have
// MIN_SAMPLES by then. Each sample stays in memory and
// is reduced to numbers by summarize(); nothing is kept or sent from here.
//   detect     the detector's function (frame -> face or null)
//   readLuma   frame -> brightness
//   signal     AbortSignal: stops between frames and throws its reason
//   onFrame    ({ progress, hint, sample }) after every frame, for the UI and /dev/face
// Resolves to summarize()'s { reading } or { failure }.
export async function sampleFace({ video, detect, readLuma, durationMs, signal, onFrame }) {
  const samples = [];
  // The first read of the camera can be slow too (the video uploads to the graphics chip), so one runs
  // before the clock starts.
  await detect(video);
  signal.throwIfAborted();
  const startedAt = performance.now();
  for (;;) {
    signal.throwIfAborted();
    const frameStart = performance.now();
    const at = frameStart - startedAt;
    if (at >= MAX_CHECK_MS || (at >= durationMs && samples.length >= MIN_SAMPLES)) break;

    const luma = readLuma(video);
    // Skip the model in the dark: there is nothing for it to find, and it saves a slow phone.
    const face = luma >= MIN_LUMA ? await detect(video) : null;
    signal.throwIfAborted();
    const sample = { at, luma, face };
    samples.push(sample);
    onFrame?.({ progress: Math.min(1, at / durationMs), hint: liveHint(samples.slice(-HINT_WINDOW)), sample });

    await wait(Math.max(0, FRAME_MS - (performance.now() - frameStart)));
  }
  return summarize(samples, performance.now() - startedAt);
}
