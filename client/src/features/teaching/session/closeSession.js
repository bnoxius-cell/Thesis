// Ending a session, from the recording tab or from recovery (plan 47, sections 2.1 and 3.4): send the
// readings left, finish it on the server, then mark this device's copy complete.
import { finishSession } from "../../../shared/api/classes.js";
import { forgetRecorded } from "./recordedHere.js";
import { deleteVideo, endRecording } from "./videoStore.js";

const warnStore = (error) => console.warn("Class session: this device's copy wasn't updated", error);

const listeners = new Set();

// Calls `listener()` after each session this tab ends, so a list fetched while it was still saving can be read
// again. Answers the function that stops it.
export function onSessionClosed(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Answers "saved" (the report exists), "deleted" (nothing was read, so the server dropped the session and
// the local video goes too), "gone" (the session or class is gone, or faculty access was removed) or
// "failed" (nothing changed here; recovery tries again). `seconds` is the video's length when known;
// otherwise the session's recorded time stands in.
export async function closeSession(session) {
  const outcome = await endSession(session);
  if (outcome !== "failed") listeners.forEach((listener) => listener());
  return outcome;
}

async function endSession({ classId, sessionId, queue, seconds }) {
  const sent = await queue.drain();
  if (sent === "failed") return "failed";
  const { data, status } = sent === "gone" ? { status: 404 } : await finishSession(classId, sessionId);
  if (status === 404) {
    // Not deleted: a 404 also means faculty access was removed, and the video is still the teacher's.
    await endRecording(sessionId, { seconds: seconds ?? 0 }).catch(warnStore);
    return "gone";
  }
  if (!data) return "failed";
  if (data.deleted) {
    await deleteVideo(sessionId).catch(warnStore);
    forgetRecorded(sessionId);
    return "deleted";
  }
  await endRecording(sessionId, { seconds: seconds ?? data.session.seconds }).catch(warnStore);
  return "saved";
}
