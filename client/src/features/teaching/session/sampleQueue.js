// A session's readings on their way to the server (plan 47, section 2.2). Each one is kept in memory and in
// IndexedDB (`pending`) until the server answers that it stored it, so a closed tab loses nothing that
// recovery can't send later.
import { sendSamples } from "../../../shared/api/classes.js";
import { MAX_BATCH } from "./sessionRules.js";
import { addPending, dropPending } from "./videoStore.js";

const warnNotKept = (error) => console.warn("Class session: a reading wasn't kept on this device", error);

// `waiting` is what IndexedDB already holds for the session (recovery), oldest first.
export function createSampleQueue({ classId, sessionId, waiting = [] }) {
  let queue = [...waiting];
  let sending = null;

  // One batch: "sent" | "ended" (the server closed the session) | "gone" (no such session or class, or
  // no faculty access) | "failed" (kept for the next try).
  async function sendBatch() {
    const batch = queue.slice(0, MAX_BATCH);
    let answer = await sendSamples(classId, sessionId, batch);
    // Another batch got in first; the server already has whatever it stored.
    if (answer.code === "retry") answer = await sendSamples(classId, sessionId, batch);
    if (answer.code === "session_ended") return "ended";
    if (answer.status === 404) return "gone";
    if (!answer.data) return "failed";
    const { lastT } = answer.data;
    if (lastT === null || lastT < batch.at(-1).t) return "failed";
    queue = queue.filter((sample) => sample.t > lastT);
    await dropPending(sessionId, lastT).catch(warnNotKept);
    return "sent";
  }

  async function sendAll() {
    while (queue.length) {
      const result = await sendBatch();
      if (result !== "sent") return result;
    }
    return "sent";
  }

  // Sends everything waiting, one batch at a time; a flush already on its way is shared.
  function flush() {
    sending ??= sendAll().finally(() => {
      sending = null;
    });
    return sending;
  }

  return {
    add(sample) {
      queue.push(sample);
      addPending(sessionId, [sample]).catch(warnNotKept);
    },
    flush,
    // After the last reading: waits for a flush on its way, then sends whatever came after it.
    async drain() {
      await sending;
      return flush();
    },
  };
}
