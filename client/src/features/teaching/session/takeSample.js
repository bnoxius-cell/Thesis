// One reading of a class session (plan 47, section 2.2). The engine is passed in, so a test can run this
// without a browser. Each face's reading is dropped as soon as it is counted and the frame is cleared on
// every way out. Nothing here is logged or sent.
import { tallySession } from "../engine/moodBands.js";

// The faces in the video's current frame as { t, relaxed, neutral, tense, unsure, smiling }, or null when
// `signal` was aborted. `t` is whole seconds of recorded time. The mood models must be loaded first, or
// the first call waits for them.
export async function takeSample({ video, t, engine, signal }) {
  let frame = null;
  try {
    signal?.throwIfAborted();
    frame = engine.canvasFromVideo(video);
    const faces = await engine.findClassFaces(frame, { signal });
    const readings = await engine.readClassFaces(frame, faces, { signal });
    signal?.throwIfAborted();
    return { t, ...tallySession(readings) };
  } catch (error) {
    if (signal?.aborted) return null;
    throw error;
  } finally {
    engine.clearPhoto(frame);
  }
}
