import { useEffect, useId, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { Button, Card, CardsSkeleton, ConfirmDialog, LoadError } from "@/shared/ui";
import Page from "@/app/shell/Page";
import NotFound from "@/app/NotFound";
import { deleteClass, newClassCode, removeMember } from "@/shared/api/classes";
import { moodTitle, scanTitle } from "@/shared/lib/classScanWords";
import { dateTimeOf } from "@/shared/lib/dates";
import ClassDialog from "./ClassDialog";
import { MOOD_LIST_DISCLAIMER, scanMeta } from "./copy";
import { MoodSummary } from "./MoodTotals";
import ReadingChooser from "./ReadingChooser";
import { useMembers, useMoods, useScans, useSessions, useTeachingClass } from "./useTeaching";
import { useAuth } from "@/pages/authentication/AuthContext";
import { wasRecordedHere } from "./session/recordedHere";
import { deleteLocalSessions } from "./session/sessionCleanup";
import { NO_SESSIONS, sessionRow } from "./session/sessionReportCopy";
import { onSessionClosed } from "./session/closeSession";
import { useOldVideoCleanup } from "./session/sessionHousekeeping";
import "@/shared/ui/classroom.css";
import "./teaching.css";

const BACK = { to: "/teaching", label: "Back to Teaching" };

function SessionsCard({ classId, sessions }) {
  const id = useId();
  const rows = sessions.data?.sessions;
  return (
    <Card as="section" className="classroom-card" aria-labelledby={id}>
      <h2 id={id} className="classroom-title">Class sessions</h2>
      {sessions.status === "loading" && <p className="classroom-text" role="status">Loading...</p>}
      {sessions.status === "failed" && <LoadError message={sessions.error} onRetry={sessions.reload} />}
      {rows?.length === 0 && <p className="classroom-text">{NO_SESSIONS}</p>}
      {rows?.length > 0 && (
        <ul className="classroom-list">
          {rows.map((session) => {
            const { title, emoji, meta } = sessionRow(session, wasRecordedHere(session.id));
            return (
              <li key={session.id} className="classroom-item">
                <div className="classroom-item__main">
                  <p className="classroom-item__title">{title}</p>
                  <p className="classroom-meta">
                    {emoji && <><span aria-hidden="true">{emoji}</span> </>}{meta}
                  </p>
                </div>
                <Button variant="secondary" to={`/teaching/${classId}/sessions/${session.id}`} aria-label={`Open ${title}, ${meta}`}>
                  Open
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function MoodCard({ classId, moods }) {
  const id = useId();
  const rows = moods.data?.moods;
  return (
    <Card as="section" className="classroom-card" aria-labelledby={id}>
      <h2 id={id} className="classroom-title">Class mood</h2>
      {moods.status === "loading" && <p className="classroom-text" role="status">Loading...</p>}
      {moods.status === "failed" && <LoadError message={moods.error} onRetry={moods.reload} />}
      {rows?.length === 0 && <p className="classroom-text">No readings yet. One photo of the class starts it.</p>}
      {rows?.length > 0 && (
        <>
          <ul className="classroom-list">
            {rows.map((mood) => (
              <li key={mood.id} className="classroom-item teach-mood__row">
                <div className="teach-mood__top">
                  <div className="classroom-item__main">
                    <p className="classroom-item__title">{moodTitle(mood)}</p>
                    <p className="classroom-meta">{dateTimeOf(mood.createdAt)}</p>
                  </div>
                  <Button variant="secondary" to={`/teaching/${classId}/moods/${mood.id}`} aria-label={`Open ${moodTitle(mood)}, ${dateTimeOf(mood.createdAt)}`}>
                    Open
                  </Button>
                </div>
                <MoodSummary counts={mood.counts} />
              </li>
            ))}
          </ul>
          <p className="classroom-meta">{MOOD_LIST_DISCLAIMER}</p>
        </>
      )}
    </Card>
  );
}

function ScansCard({ classId, scans }) {
  const id = useId();
  return (
    <Card as="section" className="classroom-card" aria-labelledby={id}>
      <h2 id={id} className="classroom-title">Class scans</h2>
      {scans.status === "loading" && <p className="classroom-text" role="status">Loading...</p>}
      {scans.status === "failed" && <LoadError message={scans.error} onRetry={scans.reload} />}
      {scans.data?.scans.length === 0 && <p className="classroom-text">No scans yet. One photo of the class starts it.</p>}
      {scans.data?.scans.length > 0 && (
        <ul className="classroom-list">
          {scans.data.scans.map((scan) => (
            <li key={scan.id} className="classroom-item">
              <div className="classroom-item__main">
                <p className="classroom-item__title">{scanTitle(scan)}</p>
                <p className="classroom-meta">{scanMeta(scan)}</p>
              </div>
              <Button variant="secondary" to={`/teaching/${classId}/scans/${scan.id}`} aria-label={`Open ${scanTitle(scan)}, ${scanMeta(scan)}`}>
                Open
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// The join code with Copy and New code. A new code is confirmed first: the old one stops working at once.
function JoinCodeCard({ row, onChanged }) {
  const id = useId();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(row.joinCode);
      toast.success("Join code copied.");
    } catch {
      toast.error("Couldn't copy that. Select the code and copy it by hand.");
    }
  };

  const close = () => {
    setAsking(false);
    setError("");
  };

  const makeNew = async () => {
    setBusy(true);
    setError("");
    const { data, error: failure } = await newClassCode(row.id);
    setBusy(false);
    if (failure) return setError(failure);
    onChanged(data.class);
    close();
    toast.success("New join code made.");
  };

  return (
    <Card as="section" className="classroom-card teach-code" aria-labelledby={id}>
      <h2 id={id} className="teach-code__label">Join code</h2>
      <p className="teach-code__value">{row.joinCode}</p>
      <p className="classroom-meta">Students join with this code themselves.</p>
      <div className="classroom-actions">
        <Button variant="secondary" onClick={copy}>Copy</Button>
        <Button variant="ghost" onClick={() => setAsking(true)}>New code</Button>
      </div>
      <ConfirmDialog
        open={asking}
        sheet
        title="Make a new join code?"
        confirmLabel="Make new code"
        busy={busy}
        onConfirm={makeNew}
        onCancel={close}
      >
        {row.joinCode} stops working. Students already in the class stay.
        {error && <span className="classroom-dialog-error" role="alert"> {error}</span>}
      </ConfirmDialog>
    </Card>
  );
}

// Names only (never who enrolled or opted in), each with Remove.
function MembersCard({ classId, members, onRemoved }) {
  const id = useId();
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rows = members.data?.members;

  const close = () => {
    setTarget(null);
    setError("");
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    const { error: failure } = await removeMember(classId, target.id);
    setBusy(false);
    if (failure) return setError(failure);
    toast.success("Student removed.");
    close();
    onRemoved();
  };

  return (
    <Card as="section" className="classroom-card classroom-card--list" aria-labelledby={id}>
      <h2 id={id} className="classroom-title">{rows ? `Members · ${rows.length}` : "Members"}</h2>
      {members.status === "loading" && <p className="classroom-text" role="status">Loading...</p>}
      {members.status === "failed" && <LoadError message={members.error} onRetry={members.reload} />}
      {rows?.length === 0 && <p className="classroom-text">Nobody has joined yet.</p>}
      {rows?.length > 0 && (
        <ul className="classroom-names">
          {rows.map((member) => (
            <li key={member.id} className="classroom-item">
              <p className="classroom-item__main classroom-item__title">{member.name}</p>
              <Button variant="ghost" onClick={() => setTarget(member)} aria-label={`Remove ${member.name}`}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
      <p className="classroom-meta">You see names only, never who agreed to scans.</p>
      <ConfirmDialog
        open={Boolean(target)}
        sheet
        tone="danger"
        title={`Remove ${target?.name} from this class?`}
        confirmLabel="Remove"
        busy={busy}
        onConfirm={remove}
        onCancel={close}
      >
        Their scan results in this class, and any saved class scan photo that shows them clearly, are deleted. This can't be undone.
        {error && <span className="classroom-dialog-error" role="alert"> {error}</span>}
      </ConfirmDialog>
    </Card>
  );
}

// Everything in the class goes with it, so the confirm lists it (Figma 45-TC-7 488:851).
function DeleteClassConfirm({ row, onClose }) {
  const navigate = useNavigate();
  const { userData } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const remove = async () => {
    setBusy(true);
    setError("");
    const { error: failure } = await deleteClass(row.id);
    setBusy(false);
    if (failure) return setError(failure);
    // A video left behind here is swept on the next visit.
    deleteLocalSessions(userData?._id, (recording) => recording.classId === row.id)
      .catch((cleanupError) => console.warn("Class sessions: this device's videos weren't deleted", cleanupError));
    toast.success("Class deleted.");
    navigate("/teaching", { replace: true });
  };

  return (
    <ConfirmDialog
      open
      sheet
      tone="danger"
      title={`Delete ${row.name}?`}
      confirmLabel="Delete class"
      busy={busy}
      onConfirm={remove}
      onCancel={onClose}
    >
      Its join code, every class scan with its photos and results, every class mood reading with its photo, and every class
      session report are deleted. Videos on this device are deleted too.
      Students are taken out of the class, and face check reports they sent you are deleted unless they're in
      another of your classes. This can't be undone.
      {error && <span className="classroom-dialog-error" role="alert"> {error}</span>}
    </ConfirmDialog>
  );
}

// /teaching/:classId (Figma 47-TC-2 491:1312): "New reading", Edit and Delete class, then class sessions, class
// mood and class scans on the left, join code and members on the right. The two histories are never merged, so they aren't compared.
export default function ClassPage() {
  const { classId } = useParams();
  const classes = useTeachingClass(classId);
  const members = useMembers(classId);
  const scans = useScans(classId);
  const moods = useMoods(classId);
  const sessions = useSessions(classId);
  useOldVideoCleanup();
  // A session still saving when the teacher left its screen ends after this list was read.
  useEffect(() => onSessionClosed(sessions.reload), [sessions.reload]);
  // "reading" | "edit" | "delete" | null: only one of the page's dialogs is open at a time.
  const [dialog, setDialog] = useState(null);
  const closeDialog = () => setDialog(null);
  const row = classes.found;

  if (row === null) return <NotFound shell />;

  // Removing someone also deletes the photos they appear in, so the scans are read again too.
  const memberRemoved = () => {
    members.reload();
    scans.reload();
  };
  const classChanged = (changed) => {
    classes.update((data) => ({ ...data, classes: data.classes.map((c) => (c.id === changed.id ? changed : c)) }));
  };

  const classSaved = (changed) => {
    classChanged(changed);
    closeDialog();
    toast.success("Class saved.");
  };

  return (
    <Page title={row?.name ?? "Class"} back={BACK}>
      {classes.status === "loading" && <CardsSkeleton />}
      {classes.status === "failed" && <LoadError message={classes.error} onRetry={classes.reload} />}
      {row && (
        <div className="classroom-stack">
          <div className="classroom-actions">
            <Button onClick={() => setDialog("reading")}>New reading</Button>
            <Button variant="secondary" onClick={() => setDialog("edit")}>Edit class</Button>
            <Button variant="ghost" className="teach-delete" onClick={() => setDialog("delete")}>Delete class</Button>
          </div>
          <div className="teach-columns">
            <div className="classroom-stack classroom-stack--tight">
              <SessionsCard classId={classId} sessions={sessions} />
              <MoodCard classId={classId} moods={moods} />
              <ScansCard classId={classId} scans={scans} />
            </div>
            <div className="classroom-stack classroom-stack--tight">
              <JoinCodeCard row={row} onChanged={classChanged} />
              <MembersCard classId={classId} members={members} onRemoved={memberRemoved} />
            </div>
          </div>
          {dialog === "reading" && <ReadingChooser row={row} onClose={closeDialog} />}
          {dialog === "edit" && <ClassDialog mode="edit" initial={row} onClose={closeDialog} onSaved={classSaved} />}
          {dialog === "delete" && <DeleteClassConfirm row={row} onClose={closeDialog} />}
        </div>
      )}
    </Page>
  );
}
