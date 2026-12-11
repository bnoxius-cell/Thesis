// This browser's copy of a session's video (plan 47, section 3.3). The Blob is only ever handed to an
// object URL, never read into memory.
import { useEffect, useState } from "react";
import { updateSession } from "@/shared/api/classes";
import { forgetRecorded, wasRecordedHere } from "./recordedHere";
import { getRecording, getVideo, openStore } from "./videoStore";

// For an ended session whose video should be on a device: { status: "here", url, seconds },
// { status: "elsewhere" | "missing" | "unavailable" }, or null while looking (and for any other session).
// Only the browser that recorded it reports it missing, and only when its database opened and has no trace
// of it. `onMissing(session)` (same identity between renders) takes the server's updated session.
export default function useSessionVideo(classId, session, onMissing) {
  const [found, setFound] = useState(null);
  const id = session?.id;
  const onDevice = session?.state === "ended" && session.video.state === "onDevice";

  useEffect(() => {
    if (!onDevice) return undefined;
    let live = true;
    let url = null;
    const show = (answer) => {
      if (live) setFound({ id, ...answer });
    };

    const look = async () => {
      await openStore();
      const video = await getVideo(id);
      if (!live) return;
      if (video) {
        url = URL.createObjectURL(video.blob);
        show({ status: "here", url, seconds: video.seconds });
        return;
      }
      const row = await getRecording(id);
      if (!row && !wasRecordedHere(id)) {
        show({ status: "elsewhere" });
        return;
      }
      show({ status: "missing" });
      if (row || !live) return;
      const { data } = await updateSession(classId, id, { videoState: "missing" });
      if (!data) return;
      forgetRecorded(id);
      onMissing(data.session);
    };

    look().catch((error) => {
      console.warn("Class session: this browser's video couldn't be opened", error);
      show({ status: wasRecordedHere(id) ? "unavailable" : "elsewhere" });
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [classId, id, onDevice, onMissing]);

  return onDevice && found?.id === id ? found : null;
}
