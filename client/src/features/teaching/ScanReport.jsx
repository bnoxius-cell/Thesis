import { useId, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { Button, Card, CardsSkeleton, Chip, ConfirmDialog, LoadError } from "@/shared/ui";
import Page from "@/app/shell/Page";
import NotFound from "@/app/NotFound";
import { deleteScan, fetchScanPhotoLink } from "@/shared/api/classes";
import { BANDS, bandOf, scanTitle } from "@/shared/lib/classScanWords";
import { REPORT_NOTICE, REPORT_NOTICE_TITLE, reportFooter, rowNote } from "./copy";
import PhotoButton from "./PhotoButton";
import { useScanReport } from "./useTeaching";
import "@/shared/ui/classroom.css";
import "./teaching.css";

function Counts({ counts }) {
  return (
    <ul className="teach-counts">
      {BANDS.map((band) => (
        <li key={band.key} className="teach-count" data-band={band.key}>
          <span className="teach-count__number">{counts[band.key]}</span>
          <span className="classroom-text">{band.label}</span>
        </li>
      ))}
    </ul>
  );
}

function Students({ classId, report }) {
  const id = useId();
  return (
    <Card as="section" className="classroom-card classroom-card--list" aria-labelledby={id}>
      <div className="classroom-row">
        <h2 id={id} className="classroom-title">Students</h2>
        {report.photoKeptUntil && (
          <PhotoButton
            fetchLink={() => fetchScanPhotoLink(classId, report.id)}
            title="Class photo"
            subtitle="Everyone who wasn't matched is pixelated."
            alt="The saved class photo. Matched faces are clear; everything else is pixelated."
          />
        )}
      </div>
      {report.rows.length === 0 && <p className="classroom-text">No results are left in this scan.</p>}
      <ul className="classroom-list classroom-list--ruled">
        {report.rows.map((row) => (
          <li key={row.studentId} className="classroom-item">
            <div className="classroom-item__main">
              <p className="classroom-item__title">{row.name}</p>
              <p className="classroom-meta">{rowNote(row)}</p>
            </div>
            <Chip tone={bandOf(row.band).tone}>{bandOf(row.band).label}</Chip>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// /teaching/:classId/scans/:scanId (Figma 44-TC-4 486:3125, phone 486:5369). The server logs every open.
export default function ScanReport() {
  const { classId, scanId } = useParams();
  const navigate = useNavigate();
  const { status, data, error, code, reload } = useScanReport(classId, scanId);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const report = data?.report;
  const classPath = `/teaching/${classId}`;

  if (code === 404) return <NotFound shell />;

  const close = () => {
    setAsking(false);
    setDeleteError("");
  };

  const remove = async () => {
    setBusy(true);
    setDeleteError("");
    const { error: failure } = await deleteScan(classId, scanId);
    setBusy(false);
    if (failure) return setDeleteError(failure);
    toast.success("Scan deleted.");
    navigate(classPath, { replace: true });
  };

  return (
    <Page title={report ? scanTitle(report) : "Class scan"} back={{ to: classPath, label: "Back to the class" }}>
      <div className="classroom-stack">
        {status === "loading" && <CardsSkeleton />}
        {status === "failed" && <LoadError message={error} onRetry={reload} />}
        {report && (
          <>
            <section className="teach-notice">
              <h2 className="teach-notice__title">{REPORT_NOTICE_TITLE}</h2>
              <p className="classroom-text">{REPORT_NOTICE}</p>
            </section>
            <Counts counts={report.counts} />
            <Students classId={classId} report={report} />
            <div className="teach-foot">
              <p className="classroom-meta">{reportFooter(report)}</p>
              <Button variant="danger" onClick={() => setAsking(true)}>Delete scan</Button>
            </div>
          </>
        )}
      </div>
      <ConfirmDialog
        open={asking}
        sheet
        tone="danger"
        title="Delete this scan?"
        confirmLabel="Delete scan"
        busy={busy}
        onConfirm={remove}
        onCancel={close}
      >
        Its results and photo are deleted for good. The record of who opened it stays.
        {deleteError && <span className="classroom-dialog-error" role="alert"> {deleteError}</span>}
      </ConfirmDialog>
    </Page>
  );
}
