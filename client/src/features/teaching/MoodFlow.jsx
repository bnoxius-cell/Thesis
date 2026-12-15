import FaceCheckHeader from "@/shared/ui/FaceCheckHeader";
import { useState } from "react";
import { BusySpinner, Button, Card, CheckRow, Field, FocusHeading, ProgressBar, Segment } from "@/shared/ui";
import { MOOD_MOMENTS } from "@/shared/lib/classScanWords";
import {
  LIMITS, MOOD_DISCARD_NOTE, MOOD_FAILURES, MOOD_NOTE_HINT, MOOD_NOTICE_HINT, MOOD_NOTICE_POINTS, MOOD_PHOTO_KEPT,
  MOOD_PRIVACY, MOOD_TIPS,
} from "./copy";
import ForClass from "./ForClass";
import MoodTotals from "./MoodTotals";
import PhotoPick from "./PhotoPick";
import useClassMood from "./useClassMood";
import useLeaveClass from "./useLeaveClass";
import "@/shared/ui/classroom.css";
import "./teaching.css";

function Heading({ children }) {
  return <FocusHeading className="classroom-heading">{children}</FocusHeading>;
}

// Asked before every photo and never remembered: the ticks live only as long as this screen.
function Confirm({ name, onContinue }) {
  const [ticked, setTicked] = useState(() => MOOD_NOTICE_POINTS.map(() => false));

  const submit = (event) => {
    event.preventDefault();
    onContinue();
  };

  return (
    <form className="classroom-focus__screen" onSubmit={submit}>
      <Heading>Before the photo</Heading>
      <p className="classroom-lead">Class mood · {name}</p>
      <Card className="classroom-card teach-checks">
        {MOOD_NOTICE_POINTS.map((point, index) => (
          <CheckRow
            key={point}
            checked={ticked[index]}
            onChange={(event) => setTicked(ticked.map((value, i) => (i === index ? event.target.checked : value)))}
          >
            {point}
          </CheckRow>
        ))}
      </Card>
      <div className="classroom-actions">
        <Button type="submit" disabled={!ticked.every(Boolean)}>Continue</Button>
      </div>
      <p className="classroom-meta">{MOOD_NOTICE_HINT}</p>
    </form>
  );
}

function Working({ step, progress, onCancel }) {
  const loading = step === "loading";
  let line = "Downloading the face reader, about 6.3 MB. Only the first time.";
  if (!loading) line = progress ? `${progress.done} of ${progress.total} read. Keep this screen open.` : "Finding faces. Keep this screen open.";
  return (
    <Card className="classroom-card">
      <FocusHeading className="classroom-title">{loading ? "Getting ready" : "Reading faces"}</FocusHeading>
      <p className="classroom-working" role="status">
        {!progress && <BusySpinner />}
        <span>{line}</span>
      </p>
      <ProgressBar
        value={progress ? progress.done / progress.total : 0}
        steady
        label={loading ? "Face reader downloaded" : "Faces read"}
      />
      <div className="classroom-actions">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </Card>
  );
}

function Result({ counts, saving, saveError, onSave, onDiscard }) {
  const [moment, setMoment] = useState("during");
  const [note, setNote] = useState("");

  const submit = (event) => {
    event.preventDefault();
    onSave({ moment, note });
  };

  return (
    <form className="classroom-focus__screen" onSubmit={submit}>
      <Heading>Class mood</Heading>
      <Card className="classroom-card teach-mood">
        <MoodTotals counts={counts} />
      </Card>
      <p className="classroom-meta">{MOOD_PHOTO_KEPT}</p>
      <p className="classroom-item__title" id="teach-mood-moment">When was this taken?</p>
      <Segment
        className="teach-moments"
        labelId="teach-mood-moment"
        options={MOOD_MOMENTS}
        value={moment}
        onChange={setMoment}
        disabled={saving}
      />
      <Field
        label="Note (optional)"
        hideLabel
        placeholder="Note, for example Midterm"
        hint={MOOD_NOTE_HINT}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        maxLength={LIMITS.note}
        autoComplete="off"
        enterKeyHint="done"
        disabled={saving}
      />
      {saveError && <p className="classroom-dialog-error" role="alert">{saveError}</p>}
      <div className="classroom-actions">
        <Button type="submit" busy={saving}>{saving ? "Saving" : "Save"}</Button>
        <Button variant="ghost" onClick={onDiscard} disabled={saving}>Discard</Button>
      </div>
      <p className="classroom-meta">{MOOD_DISCARD_NOTE}</p>
    </form>
  );
}

function Failed({ failure, onRetry, onLeave }) {
  const [title, body, action] = MOOD_FAILURES[failure.kind];
  return (
    <Card className="classroom-card">
      <FocusHeading className="classroom-title">{title}</FocusHeading>
      <p className="classroom-lead" role="alert">{failure.message ?? body}</p>
      <div className="classroom-actions">
        <Button variant="secondary" onClick={failure.kind === "gap" ? onLeave : onRetry}>{action}</Button>
      </div>
    </Card>
  );
}

// The whole reading, once the class is known. Leaving unmounts it, which drops the photo and the totals.
function Mood({ row }) {
  const mood = useClassMood(row.id);
  const { step } = mood;
  const saving = step === "saving";
  const leave = useLeaveClass(row.id, step === "confirm" || step === "pick" || step === "failed");

  const save = async (fields) => {
    if (await mood.save(fields)) leave();
  };

  // One key per screen, so each arrives with the quiet fade and takes focus; saving is the same screen.
  const screen = saving ? "result" : step;

  return (
    <div className="classroom-focus">
      <FaceCheckHeader>
        <button type="button" className="classroom-exit" onClick={leave} disabled={saving}>Exit</button>
      </FaceCheckHeader>
      <div key={screen} className="classroom-focus__screen">
        {step === "confirm" && <Confirm name={row.name} onContinue={mood.confirm} />}
        {step === "pick" && (
          <>
            <Heading>Take a class mood photo</Heading>
            <PhotoPick tips={MOOD_TIPS} privacy={MOOD_PRIVACY} onFile={mood.start} />
          </>
        )}
        {(step === "loading" || step === "reading") && <Working step={step} progress={mood.progress} onCancel={mood.restart} />}
        {screen === "result" && (
          <Result counts={mood.result.counts} saving={saving} saveError={mood.saveError} onSave={save} onDiscard={leave} />
        )}
        {step === "failed" && <Failed failure={mood.failure} onRetry={mood.restart} onLeave={leave} />}
      </div>
    </div>
  );
}

// /teaching/:classId/mood (Figma 45-MD-1 to 45-MD-5: 488:265, 488:284, 488:298, 488:317, 488:364). A focus screen.
export default function MoodFlow() {
  return <ForClass title="Class mood">{(row) => <Mood row={row} />}</ForClass>;
}
