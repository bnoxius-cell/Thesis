import { useId, useState } from "react";
import { toast } from "react-toastify";
import { Button, Card, ConfirmDialog } from "@/shared/ui";
import { deleteSessionPhoto, fetchSessionPhotoLink } from "@/shared/api/classes";
import PhotoButton from "../PhotoButton";
import PhotoCounts from "./PhotoCounts";
import { inViewLine } from "./sessionCopy";
import { DELETE_PHOTO, keptLine, photoGoneLine, photoSubtitle, photoTitle } from "./sessionReportCopy";
import "@/shared/ui/classroom.css";
import "../teaching.css";

// "Photo by photo": each photo's counts, with the kept picture to open or delete (plan 51, section 2).
// `onChanged` takes the session the server answers with; `onReload` reads it again when a photo has gone.
export default function SessionPhotos({ classId, session, onChanged, onReload }) {
  const headingId = useId();
  const [target, setTarget] = useState(null); // { photoId, number }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { samples, startedAt, photosKeptUntil } = session;

  const close = () => {
    setTarget(null);
    setError("");
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    const { data, error: failure } = await deleteSessionPhoto(classId, session.id, target.photoId);
    setBusy(false);
    if (failure) return setError(failure);
    onChanged(data.session);
    toast.success("Photo deleted.");
    close();
    return undefined;
  };

  return (
    <Card as="section" className="classroom-card teach-session-card" aria-labelledby={headingId}>
      <h2 id={headingId} className="teach-session-title">Photo by photo</h2>
      <ul className="classroom-list">
        {samples.map((sample, i) => {
          const number = i + 1;
          const gone = photoGoneLine(sample, startedAt);
          return (
            <li key={sample.t} className="classroom-item teach-photo-row">
              <p className="classroom-item__title">{photoTitle(number, sample, startedAt)}</p>
              <PhotoCounts counts={sample} />
              <p className="classroom-text">{inViewLine(sample)}</p>
              {gone ? <p className="classroom-meta">{gone}</p> : (
                <div className="classroom-actions">
                  <PhotoButton
                    fetchLink={() => fetchSessionPhotoLink(classId, session.id, sample.photoId)}
                    title="Class session photo"
                    subtitle={photoSubtitle(number, photosKeptUntil)}
                    alt="Class session photo"
                    label={`View photo ${number}`}
                    onGone={onReload}
                  />
                  <Button
                    variant="ghost"
                    className="teach-delete"
                    onClick={() => setTarget({ photoId: sample.photoId, number })}
                    aria-label={`Delete photo ${number}`}
                  >
                    Delete photo
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {photosKeptUntil && <p className="classroom-meta">{keptLine(photosKeptUntil)}</p>}
      <ConfirmDialog
        open={Boolean(target)}
        sheet
        tone="danger"
        title={DELETE_PHOTO.title}
        confirmLabel={DELETE_PHOTO.confirm}
        busy={busy}
        onConfirm={remove}
        onCancel={close}
      >
        {DELETE_PHOTO.body}
        {error && <span className="classroom-dialog-error" role="alert"> {error}</span>}
      </ConfirmDialog>
    </Card>
  );
}
