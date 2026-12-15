import FaceCheckHeader from "@/shared/ui/FaceCheckHeader";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/shared/ui";
import { giveFaceConsent, hasFaceConsent } from "@/shared/api/face";
import { useAuth } from "@/pages/authentication/AuthContext";
import usePageTitle from "@/app/usePageTitle";
import { isCheckInKind } from "@/features/checkin/questionnaires";
import "@/features/checkin/checkin.css";
import "./facecheck.css";
import { cameraPermission } from "./cameraPermission";
import CameraPreview from "./CameraPreview";
import { CaptureBody, CaptureHeading } from "./CaptureScreen";
import ConsentScreen from "./ConsentScreen";
import FailureScreen from "./FailureScreen";
import TestProfiles from "./TestProfiles";
import LoadingScreen from "./LoadingScreen";
import PermissionScreen from "./PermissionScreen";
import ResultScreen from "./ResultScreen";
import { hasCamera } from "./engine/camera";
import useFaceCheck from "./useFaceCheck";

const HOME = "/wellbeing";
const WORKING = ["starting", "loading"];

// The check-in the face check followed, from the link (?kind=pss&id=...) and the score the check-in
// result sent along. Anything that isn't a real kind and an id means no link.
function useCheckInLink() {
  const [params] = useSearchParams();
  const { state } = useLocation();
  const kind = params.get("kind");
  const id = params.get("id");
  if (!isCheckInKind(kind) || !id) return null;
  return { kind, id, score: typeof state?.score === "number" ? state.score : null };
}

// /wellbeing/face-check (Figma 469:1756 to 469:2742): consent the first time, then the camera, the
// 20 second check and the result. It saves nothing on any failure. The camera is only ever on inside
// useFaceCheck, which turns it off on leaving, so Exit, Esc and every route change are safe.
export default function FaceCheckPage() {
  const [params] = useSearchParams();
  const testing = params.get("test") === "1";
  usePageTitle(testing ? "Face check testing" : "Face check");
  return <FaceCheckSession key={String(testing)} testing={testing} />;
}

function FaceCheckSession({ testing }) {
  const navigate = useNavigate();
  const from = useLocation().state?.from;
  const checkIn = useCheckInLink();
  const { userData, getUserData } = useAuth();
  const camera = hasCamera();
  const check = useFaceCheck({ snapshot: testing });
  const { status, start, stop } = check;
  const [consenting, setConsenting] = useState(false);
  const [consentError, setConsentError] = useState("");
  const autoStarted = useRef(false);

  const hasConsent = hasFaceConsent(userData);
  const idle = status === "idle";
  const sampling = status === "sampling";

  // Back to the page the student came from, or Wellbeing when they opened the link directly.
  const leave = useCallback(() => {
    navigate(typeof from === "string" && from.startsWith("/") ? from : HOME, { replace: true });
  }, [navigate, from]);

  // Esc leaves, as Exit does. The result is already saved by then, so leaving keeps it.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") leave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [leave]);

  // A browser that already allows this site's camera goes straight to the check: the explainer is for
  // the first time. Only once per visit, so Cancel and Stop don't start it again.
  const canAutoStart = !testing && hasConsent && camera && idle;
  useEffect(() => {
    if (!canAutoStart || autoStarted.current) return undefined;
    let live = true;
    cameraPermission().then((permission) => {
      if (live && permission === "granted" && !autoStarted.current) {
        autoStarted.current = true;
        start();
      }
    });
    return () => {
      live = false;
    };
  }, [canAutoStart, start]);

  const turnOn = async () => {
    setConsenting(true);
    setConsentError("");
    const { error } = await giveFaceConsent();
    // Turned on, but the account has to be read again for the page to know: say so if that fails.
    const refreshed = error ? null : await getUserData();
    setConsenting(false);
    if (error) setConsentError(error);
    else if (!refreshed) setConsentError("Face check is on, but we couldn't refresh your account. Tap Turn on face check to try again.");
  };

  // Which screen is up. `head` is the one screen with words above the picture; the rest is all `body`.
  let screen = "wait";
  let head = null;
  let body = null;
  if (testing) {
    screen = "testing";
    body = <TestProfiles check={check} camera={camera} onLeave={leave} />;
  } else if (!camera && idle) {
    screen = "no-camera";
    body = <FailureScreen failure="no-camera" backLabel="Back to Wellbeing" onLeave={leave} />;
  } else if (userData === null) {
    screen = "wait";
  } else if (status === "done") {
    screen = "result";
    body = <ResultScreen reading={check.reading} checkIn={checkIn} onLeave={leave} />;
  } else if (status === "failed") {
    screen = `failed-${check.failure}`;
    body = <FailureScreen failure={check.failure} backLabel="Back to Wellbeing" onRetry={start} onLeave={leave} />;
  } else if (WORKING.includes(status)) {
    screen = "loading";
    body = <LoadingScreen asking={status === "starting"} onCancel={stop} />;
  } else if (sampling) {
    screen = "capture";
    head = <CaptureHeading />;
    body = <CaptureBody progress={check.progress} hint={check.hint} onStop={stop} />;
  } else if (!hasConsent) {
    screen = "consent";
    body = <ConsentScreen busy={consenting} error={consentError} onTurnOn={turnOn} onNotNow={leave} />;
  } else {
    screen = "permission";
    body = <PermissionScreen onStart={start} onNotNow={leave} />;
  }

  return (
    <div className="checkin">
      <FaceCheckHeader individual>
        <Button variant="ghost" onClick={leave}>Exit</Button>
      </FaceCheckHeader>
      <div className="checkin-main">
        <div className="checkin-column fc-column">
          {head && <div className="fc-screen">{head}</div>}
          {!testing && <CameraPreview videoRef={check.videoRef} live={sampling} />}
          {body && <div className="fc-screen" key={screen}>{body}</div>}
        </div>
      </div>
    </div>
  );
}
