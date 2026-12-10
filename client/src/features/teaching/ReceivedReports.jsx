import { useId } from "react";
import { Link } from "react-router-dom";
import { Card, Chip, LoadError } from "@/shared/ui";
import { sentLine } from "@/features/facecheck";
import { useReceivedReports } from "./useTeaching";

// "Reports sent to you" on Teaching (Figma 44-TC-5): face check reports students chose to send, names and
// dates only. Opening one is logged by the server. Hidden while there are none.
export default function ReceivedReports() {
  const titleId = useId();
  const { status, data, error, reload } = useReceivedReports();
  if (status === "loading" || data?.reports.length === 0) return null;

  return (
    <Card as="section" className="classroom-card classroom-card--list" aria-labelledby={titleId}>
      <h2 id={titleId} className="classroom-title">Reports sent to you</h2>
      {status === "failed" && <LoadError message={error} onRetry={reload} />}
      {data && (
        <ul className="classroom-list teach-reports">
          {data.reports.map((report) => (
            <li key={report.id}>
              <Link to={`/teaching/reports/${report.id}`} className="classroom-item teach-report-link">
                <span className="classroom-item__main">
                  <span className="classroom-item__title">{report.studentName}</span>
                  <span className="classroom-meta">{sentLine(report)}</span>
                </span>
                {!report.viewedAt && <Chip>New</Chip>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
