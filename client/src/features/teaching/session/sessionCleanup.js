// Removing this browser's class session videos (plan 47) when a report, class or account is deleted.
import { forgetRecorded } from "./recordedHere.js";
import { deleteVideo, dropPending, listRecordings } from "./videoStore.js";

export async function deleteLocalSession(sessionId) {
  await deleteVideo(sessionId);
  await dropPending(sessionId, Number.MAX_SAFE_INTEGER);
  forgetRecorded(sessionId);
}

// This user's recordings that `matches(row)` picks, or all of them.
export async function deleteLocalSessions(userId, matches = () => true) {
  const rows = await listRecordings(userId);
  for (const { sessionId } of rows.filter(matches)) await deleteLocalSession(sessionId);
}
