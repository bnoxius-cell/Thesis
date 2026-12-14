// Ending a session on the server (plan 51), once its photos are sent.
import { finishSession } from "../../../shared/api/classes.js";

const listeners = new Set();

// Calls `listener()` after each session this tab ends, so a list fetched while it was still saving can be read
// again. Answers the function that stops it.
export function onSessionClosed(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Answers "saved" (the report exists), "deleted" (no photo was kept, so the server dropped the session),
// "gone" (the session or class is gone, or faculty access was removed) or "failed" (try again).
export async function closeSession({ classId, sessionId }) {
  const { data, status } = await finishSession(classId, sessionId);
  let outcome = "failed";
  if (status === 404) outcome = "gone";
  else if (data) outcome = data.deleted ? "deleted" : "saved";
  if (outcome !== "failed") listeners.forEach((listener) => listener());
  return outcome;
}
