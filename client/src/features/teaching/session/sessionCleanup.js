// Removing class session videos from this browser (plan 47, section 3.4): after a delete, and for sessions
// deleted somewhere else.
import { fetchSessionIds } from "../../../shared/api/classes.js";
import { forgetRecorded } from "./recordedHere.js";
import { SESSION_ID_CAP } from "./sessionRules.js";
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

// Deletes recordings whose session the server no longer has. Only on a 200 with the whole list: an error,
// or a list cut off at the cap, must never cost a video. The local list is read first, so a recording
// that starts meanwhile can't be missing from the server's.
export async function sweepVideos(userId) {
  const local = await listRecordings(userId);
  if (!local.length) return;
  const { data } = await fetchSessionIds();
  if (!data || data.ids.length >= SESSION_ID_CAP) return;
  const listed = new Set(data.ids);
  for (const { sessionId } of local) {
    if (!listed.has(sessionId)) await deleteLocalSession(sessionId);
  }
}
