import { useCallback, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { Button, Card, CardsSkeleton, ConfirmDialog, Field, LoadError } from "@/shared/ui";
import { StatTile } from "@/shared/ui/charts";
import Page from "@/app/shell/Page";
import NotFound from "@/app/NotFound";
import { deleteSession, updateSession } from "@/shared/api/classes";
import { useSession, useTeachingClass } from "../useTeaching";
import SessionTimeline from "./SessionTimeline";
import { NOTE_HINT, NOTE_LABEL, SESSION_BANDS } from "./sessionCopy";
import { sessionSummary } from "./sessionMaths";
import {
  HONESTY_TEXT, HONESTY_TITLE, STILL_RECORDING, deleteReportText, reportTimes, reportTitle,
  sessionVerdict, summaryLines, tileValues, unreadLine,
} from "./sessionReportCopy";
import { SESSION_NOTE_MAX } from "./sessionRules";
import "@/shared/ui/classroom.css";
import "../teaching.css";

// The teacher's note, edited in place.
function Note({ classId, session, onSaved }) {
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const close = () => {
    setDraft(null);
    setError("");
  };

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const { data, error: failure } = await updateSession(classId, session.id, { note: draft.trim() });
    setBusy(false);
    if (failure) return setError(failure);
    onSaved(data.session);
    close();
  };

  if (draft === null) {
    return (
      <div className="teach-report__note">
        {session.note && <p className="classroom-text">Note: {session.note}</p>}
        <Button variant="ghost" onClick={() => setDraft(session.note)}>{session.note ? "Edit note" : "Add a note"}</Button>
      </div>
    );
  }
  return (
    <form className="classroom-stack classroom-stack--tight" onSubmit={save}>
      <Field
        label={NOTE_LABEL}
        hint={NOTE_HINT}
        error={error}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        maxLength={SESSION_NOTE_MAX}
        autoComplete="off"
        enterKeyHint="done"
        autoFocus
      />
      <div className="classroom-actions">
        <Button type="submit" busy={busy}>Save note</Button>
        <Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
      </div>
    </form>
  );
}

function Overall({ totals }) {
  const { unsure } = totals;
  const verdict = sessionVerdict(totals);
  return (
    <Card as="section" className="classroom-card teach-session-card">
      <h2 className="teach-verdict__eyebrow">Overall</h2>
      <p className="teach-verdict__title">
        <span aria-hidden="true">{verdict.emoji}</span> {verdict.text}
      </p>
      <div className="teach-report__tiles">
        {tileValues(totals).map(({ band, value }) => {
          const [emoji, word] = SESSION_BANDS[band];
          return (
            <div key={band} data-band={band}>
              <StatTile
                label={<><span aria-hidden="true">{emoji}</span> {word}</>}
                value={value}
              />
            </div>
          );
        })}
      </div>
      {unsure > 0 && (
        <p className="classroom-meta">
          <span aria-hidden="true">{SESSION_BANDS.unsure[0]}</span> {unreadLine(unsure)}
        </p>
      )}
    </Card>
  );
}

// The numbers of an ended session, and deleting it.
function Report({ classId, session }) {
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lines = summaryLines(sessionSummary(session.samples), session.startedAt);
  const reportText = deleteReportText(session, false);

  const close = () => {
    setAsking(false);
    setError("");
  };

  const confirm = async () => {
    setBusy(true);
    setError("");
    const { error: failure } = await deleteSession(classId, session.id);
    setBusy(false);
    if (failure) return setError(failure);
    toast.success("Report deleted.");
    navigate(`/teaching/${classId}`, { replace: true });
    return undefined;
  };

  return (
    <>
      <Overall totals={session.totals} />
      <SessionTimeline session={session} />
      <Card as="section" className="classroom-card teach-session-card">
        <h2 className="teach-session-title">What stood out</h2>
        <ul className="teach-session-points">
          {lines.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </Card>
      <div className="teach-advice teach-report__honesty">
        <h2 className="teach-advice__title">{HONESTY_TITLE}</h2>
        <p>{HONESTY_TEXT}</p>
      </div>
      <div className="classroom-actions">
        <Button variant="secondary" onClick={() => setAsking(true)}>Delete report</Button>
      </div>
      <ConfirmDialog
        open={asking}
        sheet
        tone="danger"
        title="Delete this report?"
        confirmLabel="Delete report"
        busy={busy}
        onConfirm={confirm}
        onCancel={close}
      >
        {reportText.body}
        {error && <span className="classroom-dialog-error" role="alert"> {error}</span>}
      </ConfirmDialog>
    </>
  );
}

// /teaching/:classId/sessions/:sessionId (Figma 47-SE-6 491:820, phone 491:1053; delete confirms 47-SE-7
// 491:920, phone 491:1154). The date and times sit in the body: the phone header shows no subtitle.
export default function SessionReport() {
  const { classId, sessionId } = useParams();
  const { found: row } = useTeachingClass(classId);
  const loaded = useSession(classId, sessionId);
  const { update } = loaded;
  const session = loaded.data?.session;
  // The server's answers to a change leave the samples out.
  const changed = useCallback(
    (next) => update((data) => ({ ...data, session: { ...data.session, ...next } })),
    [update],
  );

  if (loaded.code === 404) return <NotFound shell />;

  return (
    <Page
      title={session ? reportTitle(session) : "Class session"}
      back={{ to: `/teaching/${classId}`, label: `Back to ${row?.name ?? "class"}` }}
    >
      {loaded.status === "loading" && <CardsSkeleton />}
      {loaded.status === "failed" && <LoadError message={loaded.error} onRetry={loaded.reload} />}
      {session && (
        <div className="classroom-stack classroom-stack--tight teach-report">
          <div>
            {row && <p className="teach-verdict__eyebrow">{row.name}</p>}
            <p className="classroom-text">{reportTimes(session)}</p>
          </div>
          <Note classId={classId} session={session} onSaved={changed} />
          {session.state === "recording"
            ? <p className="classroom-text">{STILL_RECORDING}</p>
            : <Report classId={classId} session={session} />}
        </div>
      )}
    </Page>
  );
}
