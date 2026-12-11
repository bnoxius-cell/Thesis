// One class mood from a chosen photo to the four totals and the picture to keep (plans 45 and 46). The engine is passed in, so
// a test can run this without a browser. The photo lives in `photoRef` while this runs and is cleared on
// every way out; each face's reading is dropped as soon as it is counted. Nothing here sends anything.
import { MIN_READ_FACES, readableCount, tallyMood } from "./engine/moodBands.js";

// Answers { counts, image } (the JPEG Blob a save uploads), { failure: { kind } } (copy.js MOOD_FAILURES;
// a failure carries neither), or null when `signal` was aborted (the teacher cancelled or left).
export async function runMood({ file, signal, photoRef, engine, onStep }) {
  let photo = null;
  try {
    try {
      photo = await engine.canvasFromFile(file);
    } catch {
      return signal.aborted ? null : { failure: { kind: "photo" } };
    }
    signal.throwIfAborted();
    photoRef.current = photo;

    onStep({ step: "loading" });
    await engine.loadMoodModels({ onProgress: (progress) => onStep({ step: "loading", progress }) });
    signal.throwIfAborted();

    onStep({ step: "reading" });
    const faces = await engine.findClassFaces(photo, { signal });
    signal.throwIfAborted();
    if (!faces.length) return { failure: { kind: "noFaces" } };

    const readings = await engine.readClassFaces(photo, faces, {
      signal,
      onProgress: (progress) => onStep({ step: "reading", progress }),
    });
    signal.throwIfAborted();
    const counts = tallyMood(readings);
    if (readableCount(counts) < MIN_READ_FACES) return { failure: { kind: "tooFew" } };

    const image = await engine.buildMoodImage(photo);
    signal.throwIfAborted();
    return { counts, image };
  } catch {
    // Not logged: an engine error could carry photo data.
    return signal.aborted ? null : { failure: { kind: "engine" } };
  } finally {
    engine.clearPhoto(photo);
    if (photoRef.current === photo) photoRef.current = null;
  }
}
