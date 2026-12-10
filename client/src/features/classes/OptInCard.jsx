import { useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { Card, ConfirmDialog, Switch } from "@/shared/ui";
import { useAuth } from "@/pages/authentication/AuthContext";
import { setClassScans } from "@/shared/api/classes";
import { CLASS_SCAN_CONSENT_VERSION, OPT_IN_TITLE, OPT_OUT_EFFECT, optInText } from "./copy";
import { ENROL_PATH, classPath } from "./paths";

// "Include me in this class's scans", off until the student turns it on. Without a face enrolment it opens
// that first (the class stays off until they turn it on again). Turning it off asks first, because it
// deletes. `onChanged` gets the new choice.
export default function OptInCard({ row, onChanged }) {
  const titleId = useId();
  const textId = useId();
  const navigate = useNavigate();
  const { userData, getUserData } = useAuth();
  const [saving, setSaving] = useState(false); // turning on: the switch already shows it
  const [asking, setAsking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");

  const enrolFirst = () => navigate(ENROL_PATH, { state: { from: classPath(row.id) } });

  const turnOn = async () => {
    if (!userData?.classScanEnrolled) return enrolFirst();
    setSaving(true);
    const { error: failure, code } = await setClassScans(row.id, true, CLASS_SCAN_CONSENT_VERSION);
    // The account was out of date: the enrolment is gone.
    if (code === "needs_enrolment") {
      await getUserData();
      return enrolFirst();
    }
    if (failure) toast.error(failure);
    else onChanged(true);
    setSaving(false);
  };

  const close = () => {
    setAsking(false);
    setError("");
  };

  const turnOff = async () => {
    setRemoving(true);
    setError("");
    const { error: failure } = await setClassScans(row.id, false, CLASS_SCAN_CONSENT_VERSION);
    setRemoving(false);
    if (failure) return setError(failure);
    close();
    onChanged(false);
  };

  return (
    <Card as="section" className="classroom-card" aria-labelledby={titleId}>
      <div className="classes-optin">
        <div className="classroom-item__main">
          <h2 id={titleId} className="classes-optin__title">{OPT_IN_TITLE}</h2>
          <p id={textId} className="classroom-text">{optInText(row.teacherName)}</p>
        </div>
        <Switch
          labelId={titleId}
          describedBy={textId}
          checked={saving || row.scanOptIn}
          disabled={saving}
          onChange={(next) => (next ? turnOn() : setAsking(true))}
        />
      </div>
      <ConfirmDialog
        open={asking}
        sheet
        tone="danger"
        title="Leave this class's scans?"
        confirmLabel="Turn off and delete"
        busy={removing}
        onConfirm={turnOff}
        onCancel={close}
      >
        {OPT_OUT_EFFECT}
        {error && <span className="classroom-dialog-error" role="alert"> {error}</span>}
      </ConfirmDialog>
    </Card>
  );
}
