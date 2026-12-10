import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { BusySpinner, Button, Card, CardsSkeleton, Field, FocusHeading, LoadError, ProgressBar, Segment } from "@/shared/ui";
import NotFound from "@/app/NotFound";
import usePageTitle from "@/app/usePageTitle";
import { MOMENTS } from "@/shared/lib/classScanWords";
import { LIMITS, NOTE_HINT, SCAN_FAILURES, SCAN_PRIVACY, SCAN_TIPS } from "./copy";
import useClassScan from "./useClassScan";
import { useTeachingClass } from "./useTeaching";
import "@/shared/ui/classroom.css";
import "./teaching.css";

function Heading({ children }) {
  return <FocusHeading className="classroom-heading">{children}</FocusHeading>;
}

// "Take photo" opens the rear camera at full resolution where the device has one; "Choose from device"
// the gallery or files. The input is emptied as soon as the file is read, so nothing holds on to it.
function Pick({ name, onFile }) {
  const camera = useRef(null);
  const gallery = useRef(null);

  const read = (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (file) onFile(file);
  };

  return (
    <>
      <Heading>Scan {name}</Heading>
      <Card className="classroom-card">
        <ul className="teach-points">
          {SCAN_TIPS.map((tip) => <li key={tip}>{tip}</li>)}
        </ul>
        <div className="classroom-actions">
          <Button onClick={() => camera.current.click()}>Take photo</Button>
          <Button variant="secondary" onClick={() => gallery.current.click()}>Choose from device</Button>
        </div>
        <input ref={camera} type="file" accept="image/*" capture="environment" onChange={read} className="sr-only" tabIndex={-1} aria-hidden="true" />
        <input ref={gallery} type="file" accept="image/*" onChange={read} className="sr-only" tabIndex={-1} aria-hidden="true" />
      </Card>
      <p className="classroom-meta">{SCAN_PRIVACY}</p>
    </>
  );
}

function Working({ step, progress, onCancel }) {
  const loading = step === "loading";
  return (
    <>
      <Heading>{loading ? "Getting ready" : "Looking for faces"}</Heading>
      <Card className="classroom-card">
        <p className="classroom-working" role="status">
          <BusySpinner />
          <span>
            {loading
              ? "Loading the class scan tools. About 12.8 MB the first time; your browser keeps them."
              : "Your photo stays on this device. This can take a minute."}
          </span>
        </p>
        {progress?.total > 0 && (
          <>
            <ProgressBar
              value={progress.done / progress.total}
              steady
              label="Faces read"
              valueText={`${progress.done} of ${progress.total} faces`}
            />
            <p className="classroom-meta">{progress.done} of {progress.total} faces</p>
          </>
        )}
        <div className="classroom-actions">
          <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        </div>
      </Card>
    </>
  );
}

function Review({ review, saving, saveError, onSave, onRetake }) {
  const [moment, setMoment] = useState("after");
  const [note, setNote] = useState("");

  const submit = (event) => {
    event.preventDefault();
    onSave({ moment, note });
  };

  return (
    <form className="classroom-focus__screen" onSubmit={submit}>
      <Heading>This is what will be saved</Heading>
      <p className="classroom-lead">{review.matched} matched. Everything else is blurred.</p>
      <img className="teach-review" src={review.url} alt="The photo as it will be saved. Matched faces are clear; everything else is pixelated." />
      <div className="teach-moment">
        <p className="classroom-item__title" id="teach-moment">When was this taken?</p>
        <Segment labelId="teach-moment" options={MOMENTS} value={moment} onChange={setMoment} disabled={saving} />
      </div>
      <Field
        label="Note (optional)"
        hideLabel
        placeholder="Note, for example Quiz 2"
        hint={NOTE_HINT}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        maxLength={LIMITS.note}
        autoComplete="off"
        enterKeyHint="done"
        disabled={saving}
      />
      {saveError && <p className="classroom-dialog-error" role="alert">{saveError}</p>}
      <div className="classroom-actions">
        <Button type="submit" busy={saving}>{saving ? "Saving" : "Save and see results"}</Button>
        <Button variant="ghost" onClick={onRetake} disabled={saving}>Retake</Button>
      </div>
    </form>
  );
}

function Failed({ failure, onRetry, onLeave }) {
  const [title, body] = SCAN_FAILURES[failure.kind];
  return (
    <>
      <Heading>{title}</Heading>
      <Card className="classroom-card">
        <p className="classroom-lead" role="alert">{failure.message ?? body}</p>
        <div className="classroom-actions">
          <Button onClick={onRetry}>Try again</Button>
          <Button variant="ghost" onClick={onLeave}>Back to class</Button>
        </div>
      </Card>
    </>
  );
}

// The whole scan, once the class is known. Leaving unmounts it, which drops the photo and the review image.
function Scan({ row }) {
  const navigate = useNavigate();
  const scan = useClassScan(row.id);
  const { step } = scan;
  const saving = step === "saving";
  const classPath = `/teaching/${row.id}`;
  const leave = useCallback(() => navigate(classPath, { replace: true }), [navigate, classPath]);

  // Esc leaves, as Exit does, except where it would throw away a finished scan.
  useEffect(() => {
    if (step !== "pick" && step !== "failed") return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") leave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, leave]);

  const save = async (fields) => {
    const saved = await scan.save(fields);
    if (!saved) return;
    if (saved.message) toast.info(saved.message);
    navigate(`${classPath}/scans/${saved.report.id}`, { replace: true });
  };

  // One key per screen, so each arrives with the quiet fade and takes focus; saving is the same screen.
  const screen = saving ? "review" : step;

  return (
    <div className="classroom-focus">
      <button type="button" className="classroom-exit" onClick={leave} disabled={saving}>Exit</button>
      <div key={screen} className="classroom-focus__screen">
        {step === "pick" && <Pick name={row.name} onFile={scan.start} />}
        {(step === "loading" || step === "analysing") && <Working step={step} progress={scan.progress} onCancel={scan.cancel} />}
        {screen === "review" && (
          <Review review={scan.review} saving={saving} saveError={scan.saveError} onSave={save} onRetake={scan.cancel} />
        )}
        {step === "failed" && <Failed failure={scan.failure} onRetry={scan.cancel} onLeave={leave} />}
      </div>
    </div>
  );
}

// /teaching/:classId/scan (Figma 44-TC-3a 486:3023, 44-TC-3b 486:3037, phone 486:5281). A focus screen.
export default function ScanFlow() {
  const { classId } = useParams();
  const { status, found, error, reload } = useTeachingClass(classId);
  usePageTitle("Scan class");

  if (found === null) return <NotFound />;
  if (found) return <Scan row={found} />;
  return (
    <div className="classroom-focus">
      {status === "failed" ? <LoadError message={error} onRetry={reload} /> : <CardsSkeleton />}
    </div>
  );
}
