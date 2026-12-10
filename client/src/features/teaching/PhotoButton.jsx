import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Button, Modal } from "@/shared/ui";
import { fetchScanPhotoLink } from "@/shared/api/classes";
import { absoluteFileUrl } from "@/shared/lib/fileLinks";

// "View photo": asks for a short-lived link on click (each one is logged), reads the picture at once and shows
// it in a dialog. The link itself is never kept, and the picture is dropped when the dialog closes.
export default function PhotoButton({ classId, scanId }) {
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState(null); // an object URL

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo);
  }, [photo]);

  const open = async () => {
    setBusy(true);
    const { data, error } = await fetchScanPhotoLink(classId, scanId);
    let blob = null;
    if (data) {
      blob = await fetch(absoluteFileUrl(data.link.url), { credentials: "omit", referrerPolicy: "no-referrer" })
        .then((response) => (response.ok ? response.blob() : null))
        .catch(() => null);
    }
    setBusy(false);
    if (!blob) return toast.error(error || "Couldn't load the photo. Try again.");
    setPhoto(URL.createObjectURL(blob));
  };

  return (
    <>
      <Button variant="secondary" busy={busy} onClick={open}>View photo</Button>
      {photo && (
        <Modal sheet title="Class photo" subtitle="Everyone who wasn't matched is pixelated." className="teach-photo" onClose={() => setPhoto(null)}>
          <img className="teach-photo__img" src={photo} alt="The saved class photo. Matched faces are clear; everything else is pixelated." />
        </Modal>
      )}
    </>
  );
}
