import FaceCheckHeader from "@/shared/ui/FaceCheckHeader";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { createProfiles, updateProfile } from "./testProfileHistory";
import ScoreExamples from "./ScoreExamples";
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
  usePageTitle("Face check");
  const [params] = useSearchParams();
  if (params.get("test") === "1" && params.get("demo") === "1") return <ScoreExamples />;
  return params.get("test") === "1" ? <ProfileSession /> : <FaceCheckSession />;
}

function ProfileSession() {
  const [{ accounts, index, review }, dispatch] = useReducer(updateProfile, null, createProfiles);
  return <FaceCheckSession key={index} profile={accounts[index]} review={review} dispatch={dispatch} />;
}

function FaceCheckSession({ profile, review, dispatch }) {
  const navigate = useNavigate();
  const from = useLocation().state?.from;
  const checkIn = useCheckInLink();
  const { userData, getUserData } = useAuth();
  const camera = hasCamera();
  const check = useFaceCheck();
  const { status, start, stop } = check;
  const [consenting, setConsenting] = useState(false);
  const [consentError, setConsentError] = useState("");
  const autoStarted = useRef(Boolean(profile?.consent));

  const hasConsent = profile ? profile.consent : hasFaceConsent(userData);
  const complete = profile?.readings.length === 2;
  const reviewingFirst = review && profile?.readings.length === 1;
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
  const canAutoStart = hasConsent && camera && idle && !complete;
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
    if (profile) {
      dispatch({ type: "consent" });
      return;
    }
    setConsenting(true);
    setConsentError("");
    const { error } = await giveFaceConsent();
    // Turned on, but the account has to be read again for the page to know: say so if that fails.
    const refreshed = error ? null : await getUserData();
    setConsenting(false);
    if (error) setConsentError(error);
    else if (!refreshed) setConsentError("Face check is on, but we couldn't refresh your account. Tap Turn on face check to try again.");
  };

  const switchAccount = (type) => {
    stop();
    dispatch({ type, reading: check.reading, time: Date.now() });
  };

  const finishReading = () => {
    if (reviewingFirst) return dispatch({ type: "continue" });
    if (complete || profile.readings.length === 1) return switchAccount("next");
    dispatch({ type: "save", reading: check.reading, time: Date.now() });
    stop();
  };

  const discard = () => {
    if (complete || reviewingFirst) dispatch({ type: "delete" });
    stop();
  };

  // Which screen is up. `head` is the one screen with words above the picture; the rest is all `body`.
  let screen = "wait";
  let head = null;
  let body = null;
  if (profile && (complete || reviewingFirst || status === "done")) {
    screen = "result";
    body = <ResultScreen reading={check.reading ?? profile.readings.at(-1)} profile={profile} onLeave={finishReading} onDiscard={discard} />;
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
    body = <ConsentScreen local={Boolean(profile)} busy={consenting} error={consentError} onTurnOn={turnOn} onNotNow={leave} />;
  } else {
    screen = "permission";
    body = <PermissionScreen onStart={start} onNotNow={leave} />;
  }

  return (
    <div className="checkin">
      <FaceCheckHeader
        individual
        onNext={profile ? () => switchAccount("next") : undefined}
        onPrevious={profile ? () => switchAccount("previous") : undefined}
      >
        <Button variant="ghost" onClick={leave}>Exit</Button>
      </FaceCheckHeader>
      <div className="checkin-main">
        <div className="checkin-column fc-column">
          {head && <div className="fc-screen">{head}</div>}
          <CameraPreview videoRef={check.videoRef} live={sampling} />
          {body && <div className="fc-screen" key={screen}>{body}</div>}
        </div>
      </div>
    </div>
  );
}
