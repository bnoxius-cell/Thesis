import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { Button, Card, CardsSkeleton, ConfirmDialog, LoadError } from "@/shared/ui";
import Page from "@/app/shell/Page";
import NotFound from "@/app/NotFound";
import { leaveClass } from "@/shared/api/classes";
import { LEAVE_EFFECT, sessionsNote } from "./copy";
import OptInCard from "./OptInCard";
import ResultsCard from "./ResultsCard";
import { CLASSES_PATH } from "./paths";
import { useMyClasses, useMyResults } from "./useMyClasses";
import "@/shared/ui/classroom.css";
import "./classes.css";

const BACK = { to: CLASSES_PATH, label: "Back to Classes" };

function LeaveClass({ row }) {
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const close = () => {
    setAsking(false);
    setError("");
  };

  const leave = async () => {
    setBusy(true);
    setError("");
    const { error: failure } = await leaveClass(row.id);
    setBusy(false);
    if (failure) return setError(failure);
    toast.success(`You left ${row.name}.`);
    navigate(CLASSES_PATH, { replace: true });
  };

  return (
    <>
      <Button variant="danger" className="classes-leave" onClick={() => setAsking(true)}>Leave class</Button>
      <ConfirmDialog
        open={asking}
        sheet
        tone="danger"
        title={`Leave ${row.name}?`}
        confirmLabel="Leave class"
        busy={busy}
        onConfirm={leave}
        onCancel={close}
      >
        {LEAVE_EFFECT}
        {error && <span className="classroom-dialog-error" role="alert"> {error}</span>}
      </ConfirmDialog>
    </>
  );
}

// /classes/:classId (Figma 44-ST-3 486:3614, phone 486:5435).
export default function StudentClassPage() {
  const { classId } = useParams();
  const classes = useMyClasses();
  const results = useMyResults(classId);
  // One of the student's classes, out of their list (there is no single-class route).
  const row = classes.data ? classes.data.classes.find((c) => c.id === classId) ?? null : undefined;

  if (row === null) return <NotFound shell />;

  // Opting out deletes this class's results, so they are read again after either change.
  const optInChanged = (scanOptIn) => {
    classes.update((data) => ({ ...data, classes: data.classes.map((c) => (c.id === classId ? { ...c, scanOptIn } : c)) }));
    results.reload();
  };

  return (
    <Page title={row?.name ?? "Class"} back={BACK}>
      <div className="classroom-stack">
        {classes.status === "loading" && <CardsSkeleton />}
        {classes.status === "failed" && <LoadError message={classes.error} onRetry={classes.reload} />}
        {row && (
          <>
            {row.sessions && (
              <Card className="classroom-card">
                <p className="classroom-text">{sessionsNote(row.sessions)}</p>
              </Card>
            )}
            <OptInCard row={row} onChanged={optInChanged} />
            <ResultsCard results={results} />
            <LeaveClass row={row} />
          </>
        )}
      </div>
    </Page>
  );
}
