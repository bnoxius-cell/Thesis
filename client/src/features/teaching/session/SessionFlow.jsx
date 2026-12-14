import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Card, ConfirmDialog, Field, FocusHeading, Segment } from "@/shared/ui";
import { readableCount } from "../engine/moodBands";
import ForClass from "../ForClass";
import { MoodBar } from "../MoodTotals";
import useLeaveClass from "../useLeaveClass";
import {
  FIRST_PHOTO, INTERVAL_LABEL, KEEP_ON_SCREEN, LIVE_DISCLAIMER, LIVE_EYEBROW, NOTE_HINT, NOTE_LABEL,
  NOTE_PLACEHOLDER, PAUSED_LINE, PREVIEW_LABEL, SAVING_LINE, SESSION_FAILURES, SESSION_NOTICE_POINTS,
  START_LABEL, STARTING_LINE, STOP_CONFIRM, STOP_LABEL, agoLine, changeLine, clockText, failureHeading,
  inViewLine, liveCounts, liveVerdict, photoStatus, photosLine,
} from "./sessionCopy";
import { photoChange } from "./sessionMaths";
import { DEFAULT_INTERVAL, PHOTO_INTERVALS, SESSION_NOTE_MAX, intervalLabel } from "./sessionRules";
import useSessionRecorder from "./useSessionRecorder";
import "@/shared/ui/classroom.css";
import "../teaching.css";

const INTERVAL_OPTIONS = PHOTO_INTERVALS.map((value) => ({ value, label: intervalLabel(value) }));

// The three statements are read, not ticked: the one button is the confirm, asked before every session.
// `choice` is what was picked for a start the server refused.
function Before({ choice, startError, onStart }) {
  const [note, setNote] = useState(choice?.note ?? "");
  const [intervalSeconds, setIntervalSeconds] = useState(choice?.intervalSeconds ?? DEFAULT_INTERVAL);
  const intervalId = useId();

  const submit = (event) => {
    event.preventDefault();
    onStart({ note: note.trim(), intervalSeconds });
  };

  return (
    <form className="classroom-focus__screen" onSubmit={submit}>
      <FocusHeading className="classroom-heading">Before you start</FocusHeading>
      <Card className="classroom-card teach-session-card">
        <ul className="teach-session-points">
          {SESSION_NOTICE_POINTS.map((point) => <li key={point}>{point}</li>)}
        </ul>
        <div className="teach-interval">
          <p className="classroom-item__title" id={intervalId}>{INTERVAL_LABEL}</p>
          <Segment labelId={intervalId} options={INTERVAL_OPTIONS} value={intervalSeconds} onChange={setIntervalSeconds} />
        </div>
        <p className="classroom-text">{photosLine(intervalSeconds)}</p>
        <Field
          label={NOTE_LABEL}
          placeholder={NOTE_PLACEHOLDER}
          hint={NOTE_HINT}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={SESSION_NOTE_MAX}
          autoComplete="off"
          enterKeyHint="done"
        />
        {startError && <p className="classroom-dialog-error" role="alert">{startError}</p>}
        <div className="classroom-actions">
          <Button type="submit">{START_LABEL}</Button>
        </div>
      </Card>
    </form>
  );
}

// What happened to the photos, and when the next one is due.
function PhotoStatus({ session }) {
  const { text, next } = photoStatus(session);
  return (
    <p className="teach-photo-status">
      <span aria-live="polite">{text}</span>
      {next && <span> {next}</span>}
    </p>
  );
}

// How faces looked in the latest photo, and against the one before. Totals only, never a face.
function LivePanel({ paused, photos, seconds }) {
  const latest = photos.at(-1);
  if (paused || !latest) {
    return (
      <Card className="classroom-card teach-session-card">
        <p className="classroom-text">{paused ? PAUSED_LINE : `${FIRST_PHOTO} ${KEEP_ON_SCREEN}`}</p>
      </Card>
    );
  }
  const { counts } = latest;
  const verdict = liveVerdict(counts);
  const change = changeLine(photoChange(photos.at(-2)?.counts, counts));
  return (
    <Card className="classroom-card teach-session-card teach-live">
      <div className="teach-live__head">
        <p className="teach-verdict__eyebrow">{LIVE_EYEBROW}</p>
        <p className="classroom-meta">{agoLine(Math.max(0, (seconds ?? 0) - latest.t))}</p>
      </div>
      <p className="teach-live__verdict" aria-live="polite">
        <span aria-hidden="true">{verdict.emoji}</span> {verdict.text}
      </p>
      {readableCount(counts) > 0 && <MoodBar counts={{ ...counts, unsure: 0 }} />}
      <ul className="teach-live__counts">
        {liveCounts(counts).map(({ key, emoji, text }) => (
          <li key={key}><span aria-hidden="true">{emoji}</span> {text}</li>
        ))}
      </ul>
      <p className="classroom-text">{inViewLine(counts)}{change && ` ${change}`}</p>
      <p className="classroom-meta">{LIVE_DISCLAIMER} {KEEP_ON_SCREEN}</p>
    </Card>
  );
}

// Starting, live and paused share this screen, so the <video> the camera plays in stays put.
function Live({ session, videoRef, onStop }) {
  const { step, seconds, photos, notice } = session;
  const starting = step === "starting" || step === "loading";
  const paused = step === "paused";

  return (
    <>
      {starting ? (
        <FocusHeading className="classroom-heading">Starting</FocusHeading>
      ) : (
        <FocusHeading className="teach-rec">
          <span className={`teach-rec__dot${paused ? " teach-rec__dot--paused" : ""}`} aria-hidden="true" />
          {paused ? "Paused" : "Camera on"} · {clockText(seconds ?? 0)}
        </FocusHeading>
      )}
      <div className="teach-session-preview">
        {/* The live picture only: nothing is drawn on faces. */}
        <video ref={videoRef} aria-label={PREVIEW_LABEL} muted playsInline />
        {starting && <p className="teach-session-preview__note" role="status">{STARTING_LINE}</p>}
      </div>
      {notice && <p className="teach-session-alert" role="status">{notice}</p>}
      {!starting && (
        <>
          {!paused && <PhotoStatus session={session} />}
          <LivePanel paused={paused} photos={photos} seconds={seconds} />
          <div className="classroom-actions">
            <Button onClick={onStop}>{STOP_LABEL}</Button>
          </div>
        </>
      )}
    </>
  );
}

function Failed({ failure, onAction }) {
  const [title, body, action] = SESSION_FAILURES[failure.kind];
  return (
    <>
      <FocusHeading className="classroom-heading">{failureHeading(failure.kind)}</FocusHeading>
      <Card className="classroom-card teach-session-card">
        <h2 className="teach-session-title">{title}</h2>
        <p className="classroom-text" role="alert">{failure.message ?? body}</p>
        <div className="classroom-actions">
          <Button variant="secondary" onClick={onAction}>{action}</Button>
        </div>
      </Card>
    </>
  );
}

// What each failure's button does.
const RETRY = new Set(["denied", "camera-busy", "camera-failed", "engine"]);
const OPEN_REPORT = new Set(["ended", "away", "cameraLost"]);

function Session({ row }) {
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const session = useSessionRecorder(row.id, videoRef);
  const { step, sessionId, failure } = session;
  const cameraOn = step === "live" || step === "paused";
  const [confirming, setConfirming] = useState(false);
  const leave = useLeaveClass(row.id, step === "ready" || step === "failed");
  const reportPath = `/teaching/${row.id}/sessions/${sessionId}`;

  useEffect(() => {
    if (step === "done") navigate(reportPath, { replace: true });
  }, [navigate, reportPath, step]);

  const exit = () => (cameraOn ? setConfirming(true) : leave());

  const failureAction = () => {
    if (RETRY.has(failure.kind)) session.restart();
    else if (failure.kind === "saveFailed") session.retrySave();
    else if (OPEN_REPORT.has(failure.kind)) navigate(reportPath, { replace: true });
    else leave();
  };

  let screen = step;
  if (step === "starting" || step === "loading" || cameraOn) screen = "live";

  return (
    <div className="classroom-focus">
      <button type="button" className="classroom-exit" onClick={exit} disabled={step === "saving" || step === "done"}>
        Exit
      </button>
      {/* One key per screen, so each arrives with the quiet fade and takes focus. */}
      <div key={screen} className="classroom-focus__screen">
        {step === "ready" && <Before choice={session.choice} startError={session.startError} onStart={session.start} />}
        {screen === "live" && <Live session={session} videoRef={videoRef} onStop={() => session.stop()} />}
        {(step === "saving" || step === "done") && (
          <>
            <FocusHeading className="classroom-heading">Saving…</FocusHeading>
            <Card className="classroom-card teach-session-card">
              <p className="classroom-lead" role="status">{SAVING_LINE}</p>
            </Card>
          </>
        )}
        {step === "failed" && <Failed failure={failure} onAction={failureAction} />}
      </div>
      <ConfirmDialog
        open={confirming && cameraOn}
        title={STOP_CONFIRM.title}
        confirmLabel={STOP_CONFIRM.confirm}
        cancelLabel={STOP_CONFIRM.cancel}
        onConfirm={() => {
          setConfirming(false);
          session.stop();
        }}
        onCancel={() => setConfirming(false)}
      >
        {STOP_CONFIRM.body}
      </ConfirmDialog>
    </div>
  );
}

// /teaching/:classId/session (Figma 47-SE-1 to 47-SE-5: desktop 491:706, 491:737, 491:743, 491:756, 491:777,
// 491:782; phone 491:939 to 491:1015). A focus screen.
export default function SessionFlow() {
  return <ForClass title="Class session">{(row) => <Session row={row} />}</ForClass>;
}
