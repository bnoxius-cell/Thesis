import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button, Card, CardsSkeleton, LoadError } from "@/shared/ui";
import usePageTitle from "@/app/usePageTitle";
import useLoaded from "@/shared/hooks/useLoaded";
import { dayOf } from "@/shared/lib/dates";
import { fetchFaceReport } from "@/shared/api/face";
import ReportStats from "./ReportStats";
import SendReportCard from "./SendReportCard";
import { REPORT_CAVEAT, REPORT_DAYS, reportPeriod, studentStats } from "./reportWords";
import "@/shared/ui/classroom.css";

function SentNotice({ sent }) {
  return (
    <Card as="section" className="classroom-card" role="status">
      <h2 className="classroom-title">Sent to {sent.teacherName}</h2>
      <p className="classroom-text">
        They can see it until {dayOf(sent.expiresAt)}. You can take it back any time in{" "}
        <Link to="/settings/privacy">Settings, Privacy</Link>.
      </p>
    </Card>
  );
}

// /wellbeing/face-report (Figma 44-ST-5 486:3875): the student's own face check numbers of the last 30
// days, and sending them to a teacher. Sending is a separate choice each time.
export default function FaceReportPage() {
  const navigate = useNavigate();
  const from = useLocation().state?.from;
  const report = useLoaded(fetchFaceReport);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(null);
  usePageTitle("Face check report");
  const data = report.data?.report;

  const sendArea = () => {
    if (sent) return <SentNotice sent={sent} />;
    if (sending) return <SendReportCard onCancel={() => setSending(false)} onSent={setSent} />;
    return (
      <div className="classroom-actions">
        <Button onClick={() => setSending(true)}>Send to a teacher</Button>
      </div>
    );
  };

  return (
    <div className="classroom-focus">
      <button type="button" className="classroom-exit" onClick={() => navigate(typeof from === "string" ? from : "/wellbeing")}>
        Back
      </button>
      <div className="classroom-focus__screen">
        <h1 className="classroom-heading">Your face check report</h1>
        {report.status === "loading" && <CardsSkeleton />}
        {report.status === "failed" && <LoadError message={report.error} onRetry={report.reload} />}
        {data && (
          <>
            <p className="classroom-text">{reportPeriod(data)} {REPORT_CAVEAT}</p>
            <ReportStats items={studentStats(data)} />
            {data.count > 0
              ? sendArea()
              : <p className="classroom-text">No face checks in the last {REPORT_DAYS} days, so there is nothing to send yet.</p>}
          </>
        )}
      </div>
    </div>
  );
}
