// The video half of a recording (plan 47, section 3.1): a MediaRecorder on the camera stream whose pieces
// go straight to IndexedDB as they arrive, never collected in memory, so a closed tab loses at most one
// piece. Throws when the browser can't record in `mimeType`.
import { CHUNK_MS, VIDEO_BITS_PER_SECOND } from "./sessionRules.js";
import { addChunk } from "./videoStore.js";

// `onFailed()` runs once when a piece can't be stored (usually no room left); the writer has stopped by then.
export function createVideoWriter({ stream, sessionId, mimeType, onFailed }) {
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: VIDEO_BITS_PER_SECOND });
  let seq = 0;
  let writes = Promise.resolve();
  let failed = false;

  const fail = (error) => {
    if (failed) return;
    failed = true;
    console.warn("Class session: the video stopped", error);
    if (recorder.state !== "inactive") recorder.stop();
    onFailed();
  };

  recorder.ondataavailable = ({ data }) => {
    if (failed || !data.size) return;
    const piece = seq;
    seq += 1;
    // A piece queued behind one that failed isn't stored either, so the video never has a hole in it.
    writes = writes.then(() => (failed ? undefined : addChunk(sessionId, piece, data))).catch(fail);
  };
  recorder.onerror = (event) => fail(event.error);

  return {
    start: () => recorder.start(CHUNK_MS),
    get active() {
      return recorder.state !== "inactive";
    },
    pause() {
      if (recorder.state === "recording") recorder.pause();
    },
    resume() {
      if (recorder.state === "paused") recorder.resume();
    },
    // Ends the video and resolves once its last piece is stored.
    stop() {
      if (recorder.state === "inactive") return writes;
      const ended = new Promise((resolve) => recorder.addEventListener("stop", resolve, { once: true }));
      recorder.stop();
      return ended.then(() => writes);
    },
  };
}
