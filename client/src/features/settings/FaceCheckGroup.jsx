import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, ConfirmDialog, Switch } from "@/shared/ui";
import { plural } from "@/shared/lib/plural";
import { deleteFaceReadings, hasFaceConsent, withdrawFaceConsent } from "@/shared/api/face";
import { useAuth } from "@/pages/authentication/AuthContext";
import { FACE_CHECK_PATH, useFaceReadings } from "@/features/facecheck";
import SettingsRow, { SettingsGroup } from "./SettingsRow";

// The most readings the list answers with. Past it the count reads "100 or more".
const COUNT_LIMIT = 100;

const savedText = ({ status, readings }) => {
  if (status !== "ready") return "Checking your saved readings.";
  if (readings.length === 0) return "No readings saved.";
  const count = readings.length >= COUNT_LIMIT ? `${COUNT_LIMIT} or more readings` : plural(readings.length, "reading");
  return `${count} saved. Deleting removes all of them and can't be undone.`;
};

// Settings > Privacy > Face check (Figma 471:1992, off 471:2195, confirms 471:2394 and 471:2607). Turning
// it on goes through the face check's own consent screen, never a bare switch; turning it off asks
// first, because the server deletes every reading with it.
export default function FaceCheckGroup({ agreedOn }) {
  const { userData, getUserData } = useAuth();
  const navigate = useNavigate();
  const on = hasFaceConsent(userData);
  // Readings can outlive a consent that is out of date, so they stay listed (and deletable) until it is withdrawn.
  const hasRecord = Boolean(userData?.faceConsentAt);
  const saved = useFaceReadings({ limit: COUNT_LIMIT, enabled: hasRecord });
  const [dialog, setDialog] = useState(null); // "off", "delete" or null
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const open = (name) => {
    setError("");
    setDialog(name);
  };

  const turnOff = async () => {
    setBusy(true);
    const { error: failure } = await withdrawFaceConsent();
    if (!failure) await getUserData();
    setBusy(false);
    if (failure) setError(failure);
    else setDialog(null);
  };

  const deleteAll = async () => {
    setBusy(true);
    const { error: failure } = await deleteFaceReadings();
    if (!failure) saved.reload();
    setBusy(false);
    if (failure) setError(failure);
    else setDialog(null);
  };

  const hasReadings = hasRecord && saved.status === "ready" && saved.readings.length > 0;

  return (
    <SettingsGroup title="Face check">
      <SettingsRow
        label="Face check"
        hint={on ? "On. The camera is only used when you start a face check." : "Off. You haven't turned this on."}
      >
        {(labelId) => (
          <Switch
            labelId={labelId}
            checked={on}
            onChange={(next) => (next ? navigate(FACE_CHECK_PATH, { state: { from: "/settings/privacy" } }) : open("off"))}
          />
        )}
      </SettingsRow>
      {on && agreedOn && <SettingsRow label="Your agreement" hint={`You agreed on ${agreedOn}. You can turn it off any time.`} />}
      <SettingsRow label="Delete my face readings" hint={hasRecord ? savedText(saved) : "No readings saved."}>
        <Button variant="danger" disabled={!hasReadings} onClick={() => open("delete")}>Delete readings</Button>
      </SettingsRow>
      <div className="settings-row settings-row--stacked">
        <div className="settings-row__text">
          <span className="settings-row__label">How face check works</span>
          <p className="settings-row__hint">The camera picture is read on your device. It is never uploaded or saved.</p>
          <p className="settings-row__hint">We keep only a tension number, a blink rate, a quality number and the time.</p>
          <p className="settings-row__hint">It's an estimate, not a diagnosis, and it can be wrong. It never changes your PSS-10, WHO-5 or workload score.</p>
          <p className="settings-row__hint">Only you can see your readings, unless you send a report to a teacher. Turning face check off deletes your readings.</p>
        </div>
      </div>

      <ConfirmDialog
        open={dialog === "off"}
        title="Turn off face check?"
        confirmLabel="Turn off and delete"
        tone="danger"
        busy={busy}
        sheet
        onConfirm={turnOff}
        onCancel={() => setDialog(null)}
      >
        <p>This also deletes every face reading you have saved. Reports you already sent to a teacher stay until you take them back. You can turn face check back on any time.</p>
        {error && <p role="alert">{error}</p>}
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "delete"}
        title="Delete your face readings?"
        confirmLabel="Delete readings"
        tone="danger"
        busy={busy}
        sheet
        onConfirm={deleteAll}
        onCancel={() => setDialog(null)}
      >
        <p>This removes all {saved.readings.length >= COUNT_LIMIT ? `${COUNT_LIMIT} or more` : saved.readings.length} readings. It can't be undone, and face check stays on.</p>
        {error && <p role="alert">{error}</p>}
      </ConfirmDialog>
    </SettingsGroup>
  );
}
