import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Card, ConfirmDialog, Field, FocusHeading } from "@/shared/ui";
import { timeOf } from "@/shared/lib/dates";
import { readableCount } from "../engine/moodBands";
import ForClass from "../ForClass";
import { MoodBar } from "../MoodTotals";
import useLeaveClass from "../useLeaveClass";
import {
  FIRST_READING, KEEP_ON_SCREEN, LIVE_DISCLAIMER, LIVE_EYEBROW, MAY_CLEAR, NOTE_HINT, NOTE_LABEL, NOTE_PLACEHOLDER,
  NO_VIDEO_REASONS, PAUSED_LINE, PREVIEW_LABEL, SAFARI_LINE, SAVING_LINE, SESSION_FAILURES, SESSION_NOTICE_POINTS,
  START_LABEL, START_WITHOUT_VIDEO_LABEL, STARTING_LINE, STOP_CONFIRM, VIDEO_NOT_KEPT, VIDEO_STAYS, agoLine, changeLine,
  clockText, failureHeading, inViewLine, liveCounts, liveVerdict, roomLine, videoStoppedLine,
} from "./sessionCopy";
import { CHANGE_MINUTES, recentChange } from "./sessionReport";
import { SESSION_NOTE_MAX } from "./sessionRules";
import useSessionRecorder from "./useSessionRecorder";
import "@/shared/ui/classroom.css";
import "../teaching.css";

// The three statements are read, not ticked: the one button is the confirm, asked before every recording.
function Before({ room, startError, onStart }) {
  const [note, setNote] = useState("");

  const submit = (event) => {
    event.preventDefault();
    onStart({ note: note.trim(), withVideo: room.withVideo });
  };

  return (
    <form className="classroom-focus__screen" onSubmit={submit}>
      <FocusHeading className="classroom-heading">Before you record</FocusHeading>
      <Card className="classroom-card teach-session-card">
        <ul className="teach-session-points">
          {SESSION_NOTICE_POINTS.map((point) => <li key={point}>{point}</li>)}
        </ul>
        <p className="classroom-text">{VIDEO_STAYS}</p>
        <p className="classroom-text">{room.reason ? NO_VIDEO_REASONS[room.reason] : roomLine(room.minutes)}</p>
        {room.withVideo && !room.persisted && <p className="classroom-text">{MAY_CLEAR}</p>}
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
          <Button type="submit">{room.withVideo ? START_LABEL : START_WITHOUT_VIDEO_LABEL}</Button>
        </div>
      </Card>
      {room.safari && room.withVideo && <p className="classroom-meta">{SAFARI_LINE}</p>}
    </form>
  );
}

// How faces looked in the latest reading, and against a few minutes ago. Totals only, never a face.
function LivePanel({ paused, recent, seconds }) {
  const last = recent.at(-1);
  if (paused || !last) {
    return (
      <Card className="classroom-card teach-session-card">
        <p className="classroom-text">{paused ? PAUSED_LINE : `${FIRST_READING} ${KEEP_ON_SCREEN}`}</p>
      </Card>
    );
  }
  const verdict = liveVerdict(last);
  const change = changeLine(recentChange(recent), CHANGE_MINUTES);
  return (
    <Card className="classroom-card teach-session-card teach-live">
      <div className="teach-live__head">
        <p className="teach-verdict__eyebrow">{LIVE_EYEBROW}</p>
        <p className="classroom-meta">{agoLine(Math.max(0, (seconds ?? 0) - last.t))}</p>
      </div>
      <p className="teach-live__verdict" aria-live="polite">
        <span aria-hidden="true">{verdict.emoji}</span> {verdict.text}
      </p>
      {readableCount(last) > 0 && <MoodBar counts={{ ...last, unsure: 0 }} />}
      <ul className="teach-live__counts">
        {liveCounts(last).map(({ key, emoji, text }) => (
          <li key={key}><span aria-hidden="true">{emoji}</span> {text}</li>
        ))}
      </ul>
      <p className="classroom-text">{inViewLine(last)}{change && ` ${change}`}</p>
      <p className="classroom-meta">{LIVE_DISCLAIMER} {KEEP_ON_SCREEN}</p>
    </Card>
  );
}

function videoNoteText(videoNote) {
  if (videoNote?.stoppedAt) return videoStoppedLine(timeOf(videoNote.stoppedAt));
  return videoNote?.notKept ? VIDEO_NOT_KEPT : null;
}

// Starting, recording and paused share this screen, so the <video> the camera plays in stays put.
function Live({ session, videoRef, onStop }) {
  const { step, seconds, recent, videoNote } = session;
  const starting = step === "starting" || step === "loading";
  const paused = step === "paused";
  const note = videoNoteText(videoNote);

  return (
    <>
      {starting ? (
        <FocusHeading className="classroom-heading">Starting</FocusHeading>
      ) : (
        <FocusHeading className="teach-rec">
          <span className={`teach-rec__dot${paused ? " teach-rec__dot--paused" : ""}`} aria-hidden="true" />
          {paused ? "Paused" : "Recording"} · {clockText(seconds ?? 0)}
        </FocusHeading>
      )}
      <div className="teach-session-preview">
        {/* The live picture only: nothing is drawn on faces. */}
        <video ref={videoRef} aria-label={PREVIEW_LABEL} muted playsInline />
        {starting && <p className="teach-session-preview__note" role="status">{STARTING_LINE}</p>}
      </div>
      {note && <p className="teach-session-alert" role="status">{note}</p>}
      {!starting && (
        <>
          <LivePanel paused={paused} recent={recent ?? []} seconds={seconds} />
          <div className="classroom-actions">
            <Button onClick={onStop}>Stop recording</Button>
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
  const recording = step === "recording" || step === "paused";
  const [confirming, setConfirming] = useState(false);
  const leave = useLeaveClass(row.id, step === "checking" || step === "ready" || step === "failed");
  const reportPath = `/teaching/${row.id}/sessions/${sessionId}`;

  useEffect(() => {
    if (step === "done") navigate(reportPath, { replace: true });
  }, [navigate, reportPath, step]);

  const exit = () => (recording ? setConfirming(true) : leave());

  const failureAction = () => {
    if (RETRY.has(failure.kind)) session.restart();
    else if (failure.kind === "noVideo") session.restart({ withVideo: false });
    else if (failure.kind === "saveFailed") session.retrySave();
    else if (OPEN_REPORT.has(failure.kind)) navigate(reportPath, { replace: true });
    else leave();
  };

  let screen = step;
  if (step === "starting" || step === "loading" || recording) screen = "live";

  return (
    <div className="classroom-focus">
      <button type="button" className="classroom-exit" onClick={exit} disabled={step === "saving" || step === "done"}>
        Exit
      </button>
      {/* One key per screen, so each arrives with the quiet fade and takes focus. */}
      <div key={screen} className="classroom-focus__screen">
        {step === "ready" && <Before room={session.room} startError={session.startError} onStart={session.start} />}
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
        open={confirming && recording}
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
