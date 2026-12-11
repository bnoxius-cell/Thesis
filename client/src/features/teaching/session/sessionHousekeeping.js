// Tidying this device's class session recordings when Teaching or a class page opens (plan 47, section 3.4).
import { useEffect } from "react";
import { useAuth } from "@/pages/authentication/AuthContext";
import { closeSession } from "./closeSession";
import { sweepVideos } from "./sessionCleanup";
import { createSampleQueue } from "./sampleQueue";
import { whenFree } from "./sessionLock";
import { listRecordings, pendingFor } from "./videoStore";

// Recovery: a recording left unfinished by a closed tab or a crash (no tab holds its lock) sends the readings
// it kept, then ends the session. One the server can't be reached for stays as it is for the next visit.
// Answers how many were ended.
export async function recoverSessions(userId) {
  const unfinished = (await listRecordings(userId)).filter((row) => !row.complete);
  let ended = 0;
  for (const { sessionId, classId } of unfinished) {
    await whenFree(sessionId, async () => {
      const queue = createSampleQueue({ classId, sessionId, waiting: await pendingFor(sessionId) });
      if ((await closeSession({ classId, sessionId, queue })) !== "failed") ended += 1;
    });
  }
  return ended;
}

// Runs the housekeeping once for the signed-in teacher: recovery, then the sweep of videos whose session
// was deleted elsewhere. `onRecovered` (same identity between renders) runs when recovery ended a session.
export function useSessionHousekeeping(onRecovered) {
  const { userData } = useAuth();
  const userId = userData?._id;
  useEffect(() => {
    if (!userId) return;
    recoverSessions(userId)
      .then((ended) => ended && onRecovered?.())
      .catch((error) => console.warn("Class sessions: recovering a recording failed", error))
      .then(() => sweepVideos(userId))
      .catch((error) => console.warn("Class sessions: clearing deleted videos failed", error));
  }, [onRecovered, userId]);
}
