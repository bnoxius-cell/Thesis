import { useState } from "react";
import { Button, ConfirmDialog } from "@/shared/ui";
import { dayOf } from "@/shared/lib/dates";
import { plural } from "@/shared/lib/plural";
import useLoaded from "@/shared/hooks/useLoaded";
import { fetchEnrolment, fetchMyClasses, unenrolFace } from "@/shared/api/classes";
import { useAuth } from "@/pages/authentication/AuthContext";
import { ENROL_PATH, UNENROL_EFFECT } from "@/features/classes";
import SettingsRow, { SettingsGroup } from "./SettingsRow";

const includedText = ({ status, data }) => {
  if (status === "loading") return "Checking your classes.";
  if (status === "failed") return null;
  const count = data.classes.filter((row) => row.scanOptIn).length;
  return count ? `Included in ${plural(count, "class", "classes")}` : "Not included in any class yet.";
};

// Settings > Privacy > Class face scans (Figma 44-ST-4 486:3749). Setting up goes through the enrolment's
// own consent screen; turning it off asks first, because it deletes.
export default function ClassScansGroup() {
  const { getUserData } = useAuth();
  const enrolment = useLoaded(fetchEnrolment);
  const classes = useLoaded(fetchMyClasses);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { status, data } = enrolment;

  const close = () => {
    setAsking(false);
    setError("");
  };

  const turnOff = async () => {
    setBusy(true);
    setError("");
    const { error: failure } = await unenrolFace();
    if (!failure) {
      await getUserData();
      enrolment.reload();
      classes.reload();
    }
    setBusy(false);
    if (failure) setError(failure);
    else close();
  };

  return (
    <SettingsGroup title="Class face scans">
      {status === "loading" && <SettingsRow label="Checking class face scans." />}
      {status === "failed" && (
        <SettingsRow label="Couldn't check class face scans" hint={enrolment.error} stacked>
          <Button variant="secondary" onClick={enrolment.reload}>Try again</Button>
        </SettingsRow>
      )}
      {data?.enrolled && (
        <SettingsRow label={`Enrolled on ${dayOf(data.consentAt)}`} hint={includedText(classes)} stacked>
          <Button variant="danger" onClick={() => setAsking(true)}>Turn off and delete</Button>
        </SettingsRow>
      )}
      {data && !data.enrolled && (
        <SettingsRow label="Not enrolled" hint="Teachers can't match your face in class photos." stacked>
          <Button variant="secondary" to={ENROL_PATH} state={{ from: "/settings/privacy" }}>Set up</Button>
        </SettingsRow>
      )}
      <ConfirmDialog
        open={asking}
        title="Turn off class face scans?"
        confirmLabel="Turn off and delete"
        tone="danger"
        busy={busy}
        sheet
        onConfirm={turnOff}
        onCancel={close}
      >
        <p>{UNENROL_EFFECT}</p>
        {error && <p role="alert">{error}</p>}
      </ConfirmDialog>
    </SettingsGroup>
  );
}
