import { useId } from "react";
import { Button, Card } from "@/shared/ui";
import { isSafari } from "./deviceLabel";
import { SAFARI_LINE } from "./sessionCopy";
import { SEEK_HINT, VIDEO_KEPT, videoLine } from "./sessionReportCopy";

// A MediaRecorder WebM says its length is Infinity until the browser has been to the end, and can't seek
// before that.
function findDuration({ currentTarget: video }) {
  if (video.duration !== Infinity) return;
  const rewind = () => {
    if (video.duration === Infinity) return;
    video.removeEventListener("durationchange", rewind);
    video.currentTime = 0;
  };
  video.addEventListener("durationchange", rewind);
  video.currentTime = 1e101;
}

// The report's video panel. `local` is useSessionVideo's answer; `videoRef` lets the timeline seek.
export default function SessionVideo({ session, local, videoRef, onDelete }) {
  const id = useId();
  const { state, device } = session.video;
  const playing = state === "onDevice" && local?.status === "here";
  return (
    <Card as="section" className="classroom-card teach-session-card" aria-labelledby={id}>
      <h2 id={id} className="teach-session-title">Video</h2>
      {playing ? (
        <>
          <video
            ref={videoRef}
            className="teach-report__video"
            src={local.url}
            aria-label="Session video"
            controls
            playsInline
            preload="metadata"
            onLoadedMetadata={findDuration}
          />
          <p className="classroom-meta">{VIDEO_KEPT} {SEEK_HINT}</p>
          {isSafari(navigator.userAgent) && <p className="classroom-meta">{SAFARI_LINE}</p>}
          <div className="classroom-actions">
            <Button variant="secondary" onClick={onDelete}>Delete video</Button>
          </div>
        </>
      ) : (
        <p className="classroom-text" role="status">{videoLine(state === "onDevice" ? local?.status : state, device)}</p>
      )}
    </Card>
  );
}
