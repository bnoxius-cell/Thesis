import { useId } from "react";
import { useParams } from "react-router-dom";
import { Card, CardsSkeleton, LoadError } from "@/shared/ui";
import Page from "@/app/shell/Page";
import NotFound from "@/app/NotFound";
import { dayOf } from "@/shared/lib/dates";
import { READING_WORDS, REPORT_CAVEAT, ReportStats, checkInRows, sentLine, teacherStats } from "@/features/facecheck";
import { useReceivedReport } from "./useTeaching";
import "@/shared/ui/classroom.css";
import "./teaching.css";

function RowsCard({ title, rows, footer }) {
  const id = useId();
  return (
    <Card as="section" className="classroom-card classroom-card--list" aria-labelledby={id}>
      <h2 id={id} className="classroom-title">{title}</h2>
      <ul className="classroom-list">
        {rows.map((row) => (
          <li key={row.key} className="classroom-item">
            <div className="classroom-item__main">
              <p className="classroom-item__title">{row.title}</p>
              <p className="classroom-meta">{row.detail}</p>
            </div>
          </li>
        ))}
      </ul>
      {footer && <p className="classroom-meta teach-report-foot">{footer}</p>}
    </Card>
  );
}

const readingRows = (readings) => readings.map((reading, index) => ({
  key: `${reading.at}-${index}`,
  title: dayOf(reading.at),
  detail: READING_WORDS[reading.comparison],
}));

// /teaching/reports/:reportId (Figma 44-TC-5 486:3303): a face check report a student sent this teacher.
// The server logs every open; a report taken back, expired or sent to someone else is a 404.
export default function SentReport() {
  const { reportId } = useParams();
  const { status, data, error, code, reload } = useReceivedReport(reportId);
  const report = data?.report;

  if (code === 404) return <NotFound shell />;

  const checkIns = report ? checkInRows(report.snapshot.checkIns) : [];

  return (
    <Page title={report ? report.studentName : "Face check report"} back={{ to: "/teaching", label: "Back to Teaching" }}>
      <div className="classroom-stack">
        {status === "loading" && <CardsSkeleton />}
        {status === "failed" && <LoadError message={error} onRetry={reload} />}
        {report && (
          <>
            <p className="classroom-text">{sentLine(report)} unless they take it back</p>
            <ReportStats items={teacherStats(report.snapshot)} />
            <RowsCard title="Readings" rows={readingRows(report.snapshot.readings)} footer={REPORT_CAVEAT} />
            {checkIns.length > 0 && <RowsCard title="Check-ins they included" rows={checkIns} />}
          </>
        )}
      </div>
    </Page>
  );
}
