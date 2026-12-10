import { useEffect, useRef, useState } from "react";
import { FocusHeading } from "@/shared/ui";
import { CameraError, captureEnrolment } from "@/features/facecheck";
import { CAPTURE_HINTS, CAPTURE_STEPS, CAPTURE_TITLE } from "./copy";

// The engine's frame count, for the dots before its first frame report.
const NO_FRAMES = { hint: null, captured: 0, needed: 3 };

// Runs one capture on `videoRef` when the screen appears. Leaving or hiding the tab stops it (and the
// camera); the outcome goes to onCaptured(descriptors) or onFailed(code), once. Both must keep the same
// identity between renders.
function useCapture(videoRef, onCaptured, onFailed) {
  const [step, setStep] = useState("loading");
  const [frame, setFrame] = useState(NO_FRAMES);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let reached = "loading";
    let settled = false;
    const onVisibility = () => {
      if (!document.hidden || settled) return;
      controller.abort();
      onFailed("interrupted");
    };
    document.addEventListener("visibilitychange", onVisibility);

    captureEnrolment({
      video: videoRef.current,
      signal,
      onStep: (next) => {
        reached = next;
        setStep(next);
      },
      onFrame: setFrame,
    })
      .then(({ descriptors, failure }) => {
        if (signal.aborted) return;
        settled = true;
        if (failure) onFailed(failure);
        else onCaptured(descriptors);
      })
      .catch((error) => {
        if (signal.aborted) return;
        settled = true;
        console.error("Face enrolment capture failed", error);
        if (error instanceof CameraError) onFailed(error.reason);
        else onFailed(reached === "loading" ? "load-failed" : "capture-failed");
      });

    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [videoRef, onCaptured, onFailed]);

  return { step, frame };
}

// "2 of 3. Hold still for a moment.", or what is happening before the first frame.
function statusText({ saving, step, frame }) {
  if (saving) return CAPTURE_STEPS.saving;
  if (step !== "capturing" || !frame.hint) return CAPTURE_STEPS[step];
  return `${frame.captured} of ${frame.needed}. ${CAPTURE_HINTS[frame.hint] ?? CAPTURE_HINTS.ok}`;
}

// The camera, an oval to sit in and a dot per frame read (Figma 44-ST-2b 486:3607). Frames are read on this
// device and dropped; only the numbers leave this screen. `saving` is while they are being stored.
export default function EnrolCapture({ saving, onCaptured, onFailed }) {
  const videoRef = useRef(null);
  const { step, frame } = useCapture(videoRef, onCaptured, onFailed);
  const watch = !saving && frame.hint !== null && frame.hint !== "ok";

  return (
    <>
      <FocusHeading className="classroom-heading">{CAPTURE_TITLE}</FocusHeading>
      <div className="enrol-camera" data-watch={watch || undefined} aria-hidden="true">
        <video ref={videoRef} className="enrol-camera__video" muted playsInline />
        <span className="enrol-camera__guide" />
      </div>
      <p className="enrol-status" data-watch={watch || undefined} role="status">
        <span className="enrol-dots" aria-hidden="true">
          {Array.from({ length: frame.needed }, (_, index) => (
            <span key={index} className="enrol-dot" data-on={index < frame.captured || undefined} />
          ))}
        </span>
        <span>{statusText({ saving, step, frame })}</span>
      </p>
    </>
  );
}
