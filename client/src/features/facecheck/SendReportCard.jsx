import { useId, useState } from "react";
import { Button, Card, CheckRow, Chip, LoadError, Skeleton } from "@/shared/ui";
import useLoaded from "@/shared/hooks/useLoaded";
import { fetchReportRecipients, sendFaceReport } from "@/shared/api/face";
import { SEND_NOTE } from "./reportWords";

function Teachers({ recipients, chosen, onChoose }) {
  const name = useId();
  return (
    <fieldset className="face-report-teachers">
      <legend className="sr-only">Teacher</legend>
      {recipients.map((teacher) => (
        <label key={teacher.id} className="face-report-teacher">
          <input
            type="radio"
            name={name}
            className="face-report-teacher__input"
            checked={chosen === teacher.id}
            onChange={() => onChoose(teacher.id)}
          />
          <span className="classroom-item__main">
            <span className="classroom-item__title">{teacher.name}</span>
            <span className="classroom-meta">{teacher.className}</span>
          </span>
          <Chip className="face-report-teacher__mark" aria-hidden="true">Selected</Chip>
        </label>
      ))}
    </fieldset>
  );
}

// Send to a teacher (Figma 44-ST-5 486:3889): only teachers of the student's own classes, check-in scores
// off by default, and an 18+ tick. `onSent(sent)` gets the server's { id, teacherName, sentAt, expiresAt }.
export default function SendReportCard({ onCancel, onSent }) {
  const titleId = useId();
  const recipients = useLoaded(fetchReportRecipients);
  const [picked, setPicked] = useState(null);
  const [includeCheckIns, setIncludeCheckIns] = useState(false);
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = recipients.data?.recipients;
  const chosen = picked ?? (list?.length === 1 ? list[0].id : null);

  const send = async () => {
    setBusy(true);
    setError("");
    const { data, error: failure } = await sendFaceReport({ facultyId: chosen, includeCheckIns, adult });
    setBusy(false);
    if (failure) setError(failure);
    else onSent(data.sent);
  };

  return (
    <Card as="section" className="classroom-card face-report-send" aria-labelledby={titleId}>
      <h2 id={titleId} className="classroom-title">Send to a teacher</h2>
      {recipients.status === "loading" && <Skeleton height="44px" />}
      {recipients.status === "failed" && <LoadError message={recipients.error} onRetry={recipients.reload} />}
      {list?.length === 0 && (
        <>
          <p className="classroom-text">You can send it to a teacher of a class you're in. Join a class with its code first.</p>
          <div className="classroom-actions">
            <Button variant="secondary" to="/classes">Go to Classes</Button>
            <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          </div>
        </>
      )}
      {list?.length > 0 && (
        <>
          <Teachers recipients={list} chosen={chosen} onChoose={setPicked} />
          <hr className="face-report-rule" />
          <CheckRow checked={includeCheckIns} onChange={(event) => setIncludeCheckIns(event.target.checked)}>
            Also include my latest PSS-10 and WHO-5 results
          </CheckRow>
          <CheckRow checked={adult} onChange={(event) => setAdult(event.target.checked)}>
            I'm 18 or older
          </CheckRow>
          <p className="classroom-text">{SEND_NOTE}</p>
          {error && <p className="classroom-dialog-error" role="alert">{error}</p>}
          <div className="classroom-actions">
            <Button busy={busy} disabled={!chosen || !adult} onClick={send}>Send report</Button>
            <Button variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
          </div>
        </>
      )}
    </Card>
  );
}
