import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { Button, Card, CardsSkeleton, ConfirmDialog, LoadError } from "@/shared/ui";
import Page from "@/app/shell/Page";
import NotFound from "@/app/NotFound";
import { deleteMood, fetchMoodPhotoLink } from "@/shared/api/classes";
import { moodMoment } from "@/shared/lib/classScanWords";
import { dateTimeOf, dayOf } from "@/shared/lib/dates";
import { moodPhotoLine } from "./copy";
import MoodTotals from "./MoodTotals";
import PhotoButton from "./PhotoButton";
import { useMood, useTeachingClass } from "./useTeaching";
import "@/shared/ui/classroom.css";
import "./teaching.css";

// /teaching/:classId/moods/:moodId (Figma 45-MD-6 488:397, delete confirm 488:632).
export default function MoodReading() {
  const { classId, moodId } = useParams();
  const navigate = useNavigate();
  const { found: row } = useTeachingClass(classId);
  const reading = useMood(classId, moodId);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mood = reading.data?.mood;
  const classPath = `/teaching/${classId}`;

  if (reading.code === 404) return <NotFound shell />;

  const close = () => {
    setAsking(false);
    setError("");
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    const { error: failure } = await deleteMood(classId, moodId);
    setBusy(false);
    if (failure) return setError(failure);
    toast.success("Reading deleted.");
    navigate(classPath, { replace: true });
  };

  return (
    <Page
      title={mood ? moodMoment(mood.moment) : "Class mood"}
      subtitle={mood && dateTimeOf(mood.createdAt)}
      back={{ to: classPath, label: `Back to ${row?.name ?? "class"}` }}
    >
      {reading.status === "loading" && <CardsSkeleton />}
      {reading.status === "failed" && <LoadError message={reading.error} onRetry={reading.reload} />}
      {mood && (
        <div className="classroom-stack teach-reading">
          <Card className="classroom-card teach-mood">
            {mood.note && <p className="teach-mood__note">{mood.note}</p>}
            <MoodTotals counts={mood.counts} />
            <div className="classroom-row">
              <p className="classroom-meta">{moodPhotoLine(mood)}</p>
              {mood.photoKeptUntil && (
                <PhotoButton
                  fetchLink={() => fetchMoodPhotoLink(classId, moodId)}
                  title="Class mood photo"
                  subtitle={`Kept until ${dayOf(mood.photoKeptUntil)}. Only you can open it.`}
                  alt="The class photo kept with this reading."
                  onGone={reading.reload}
                />
              )}
            </div>
          </Card>
          <div className="classroom-actions">
            <Button variant="ghost" className="teach-delete" onClick={() => setAsking(true)}>Delete reading</Button>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={asking}
        sheet
        tone="danger"
        title="Delete this reading?"
        confirmLabel="Delete reading"
        busy={busy}
        onConfirm={remove}
        onCancel={close}
      >
        The totals, your note and the photo are deleted. This can't be undone.
        {error && <span className="classroom-dialog-error" role="alert"> {error}</span>}
      </ConfirmDialog>
    </Page>
  );
}
