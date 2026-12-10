import { useState } from "react";
import { toast } from "react-toastify";
import { Button } from "@/shared/ui";
import useLoaded from "@/shared/hooks/useLoaded";
import { fetchSentReports, takeBackReport } from "@/shared/api/face";
import { sentLine } from "@/features/facecheck";
import SettingsRow, { SettingsGroup } from "./SettingsRow";

function SentRow({ report, onTakenBack }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const takeBack = async () => {
    setBusy(true);
    setError("");
    const { error: failure } = await takeBackReport(report.id);
    setBusy(false);
    if (failure) return setError(failure);
    toast.success(`Taken back. ${report.teacherName} can't see it any more.`);
    onTakenBack(report.id);
  };

  return (
    <SettingsRow label={`To ${report.teacherName}`} hint={sentLine(report)} error={error} stacked>
      <Button variant="secondary" busy={busy} onClick={takeBack}>Take back</Button>
    </SettingsRow>
  );
}

// Settings > Privacy > Reports you sent (Figma 44-ST-4 486:3867): face check reports the student's teachers
// can still see, each with Take back. Taking back is the safe direction, so it doesn't ask first. Hidden
// until there is something to show.
export default function SentReportsGroup() {
  const { status, data, error, reload, update } = useLoaded(fetchSentReports);
  if (status === "loading" || data?.sent.length === 0) return null;

  const forget = (id) => update((prev) => ({ ...prev, sent: prev.sent.filter((row) => row.id !== id) }));

  return (
    <SettingsGroup title="Reports you sent">
      {status === "failed" && (
        <SettingsRow label="Couldn't load the reports you sent" hint={error} stacked>
          <Button variant="secondary" onClick={reload}>Try again</Button>
        </SettingsRow>
      )}
      {data?.sent.map((report) => <SentRow key={report.id} report={report} onTakenBack={forget} />)}
    </SettingsGroup>
  );
}
