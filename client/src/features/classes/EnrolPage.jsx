import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, Card, FocusHeading } from "@/shared/ui";
import usePageTitle from "@/app/usePageTitle";
import { useAuth } from "@/pages/authentication/AuthContext";
import { toBase64Float32 } from "@/features/facecheck";
import { enrolFace } from "@/shared/api/classes";
import { CLASS_SCAN_CONSENT_VERSION, DONE_TEXT, DONE_TITLE, ENROL_FAILURES } from "./copy";
import EnrolCapture from "./EnrolCapture";
import EnrolConsent from "./EnrolConsent";
import { CLASSES_PATH } from "./paths";
import "@/shared/ui/classroom.css";
import "./classes.css";

// Where the student came from, and what the way back is called there.
function useReturn() {
  const from = useLocation().state?.from;
  const path = typeof from === "string" && from.startsWith("/") ? from : CLASSES_PATH;
  if (path.startsWith("/settings")) return { path, label: "Back to Settings" };
  return { path, label: path === CLASSES_PATH ? "Go to Classes" : "Back to the class" };
}

function Outcome({ title, text, alert, children }) {
  return (
    <>
      <FocusHeading className="classroom-heading">{title}</FocusHeading>
      <Card className="classroom-card">
        <p className="classroom-lead" role={alert ? "alert" : undefined}>{text}</p>
        <div className="classroom-actions">{children}</div>
      </Card>
    </>
  );
}

// /classes/enrol: agree, three camera frames, done (Figma 44-ST-2a and 2b). A focus screen. Only face
// numbers are sent, and they're never kept in state here.
export default function EnrolPage() {
  usePageTitle("Class face scans");
  const navigate = useNavigate();
  const back = useReturn();
  const { getUserData } = useAuth();
  // { step: "consent" | "capture" | "saving" | "done" | "failed", failure?: { code, message? } }
  const [state, setState] = useState({ step: "consent" });
  const { step, failure } = state;
  const saving = step === "saving";
  const leave = useCallback(() => navigate(back.path, { replace: true }), [navigate, back.path]);

  // Esc leaves, as Exit does, except while the numbers are being saved.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape" && !saving) leave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [leave, saving]);

  const failed = useCallback((code, message) => setState({ step: "failed", failure: { code, message } }), []);

  // The camera only opens after both ticks, so this is the agreed, adult student.
  const save = useCallback(async (descriptors) => {
    setState({ step: "saving" });
    const { error } = await enrolFace({
      version: CLASS_SCAN_CONSENT_VERSION,
      adult: true,
      descriptors: descriptors.map(toBase64Float32),
    });
    if (error) return failed("server", error);
    await getUserData();
    setState({ step: "done" });
    // getUserData is new on every render of the provider; it must not restart the capture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed]);

  const capture = () => setState({ step: "capture" });
  const [failureTitle, failureText] = failure ? ENROL_FAILURES[failure.code] ?? ENROL_FAILURES["capture-failed"] : [];

  // One key per screen, so each arrives with the quiet fade; saving stays on the camera screen.
  const screen = saving ? "capture" : step;

  return (
    <div className="classroom-focus">
      {step !== "consent" && (
        <button type="button" className="classroom-exit" onClick={leave} disabled={saving}>Exit</button>
      )}
      <div key={screen} className="classroom-focus__screen">
        {step === "consent" && <EnrolConsent onAgree={capture} onNotNow={leave} />}
        {screen === "capture" && <EnrolCapture saving={saving} onCaptured={save} onFailed={failed} />}
        {step === "done" && (
          <Outcome title={DONE_TITLE} text={DONE_TEXT}>
            <Button onClick={leave}>{back.label}</Button>
          </Outcome>
        )}
        {step === "failed" && (
          <Outcome title={failureTitle} text={failure.message ?? failureText} alert>
            <Button onClick={capture}>Try again</Button>
            <Button variant="ghost" onClick={leave}>Not now</Button>
          </Outcome>
        )}
      </div>
    </div>
  );
}
