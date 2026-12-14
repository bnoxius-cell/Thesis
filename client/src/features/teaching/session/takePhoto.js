// One photo of a class session (plan 51). The engine is passed in, so a test can run this without a browser.
// Each face's reading is dropped as soon as it is counted and the frame is cleared on every way out. Nothing
// here is logged or sent.
import { MIN_READ_FACES, readableCount, tallySession } from "../engine/moodBands.js";

// The video's current frame as { counts: { t, relaxed, neutral, tense, unsure, smiling }, image }, or null
// when `signal` was aborted. `image` is the plain JPEG Blob to upload, null when no face could be read (such
// a photo isn't kept). `t` is whole seconds since the camera opened. The mood models must be loaded first,
// or the first call waits for them.
export async function takePhoto({ video, t, engine, signal }) {
  let frame = null;
  try {
    signal?.throwIfAborted();
    frame = engine.canvasFromVideo(video);
    const faces = await engine.findClassFaces(frame, { signal });
    const readings = await engine.readClassFaces(frame, faces, { signal });
    signal?.throwIfAborted();
    const counts = { t, ...tallySession(readings) };
    const image = readableCount(counts) >= MIN_READ_FACES ? await engine.buildMoodImage(frame) : null;
    signal?.throwIfAborted();
    return { counts, image };
  } catch (error) {
    if (signal?.aborted) return null;
    throw error;
  } finally {
    engine.clearPhoto(frame);
  }
}
