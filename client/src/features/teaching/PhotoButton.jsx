import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Button, Modal } from "@/shared/ui";
import { absoluteFileUrl } from "@/shared/lib/fileLinks";

// "View photo": asks for a short-lived link on click (each one is logged), reads the picture at once and shows
// it in a dialog. The link itself is never kept, and the picture is dropped when the dialog closes.
// `fetchLink` asks for the link; `onGone` runs when the server says there's no photo any more. `label` names
// the button for screen readers on a page with several.
export default function PhotoButton({ fetchLink, title, subtitle, alt, label, onGone }) {
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState(null); // an object URL

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo);
  }, [photo]);

  const open = async () => {
    setBusy(true);
    const { data, error, status } = await fetchLink();
    let blob = null;
    if (data) {
      blob = await fetch(absoluteFileUrl(data.link.url), { credentials: "omit", referrerPolicy: "no-referrer" })
        .then((response) => (response.ok ? response.blob() : null))
        .catch(() => null);
    }
    setBusy(false);
    if (!blob) {
      toast.error(error || "Couldn't load the photo. Try again.");
      if (status === 404 || status === 410) onGone?.();
      return;
    }
    setPhoto(URL.createObjectURL(blob));
  };

  return (
    <>
      <Button variant="secondary" busy={busy} onClick={open} aria-label={label}>View photo</Button>
      {photo && (
        <Modal sheet title={title} subtitle={subtitle} className="teach-photo" onClose={() => setPhoto(null)}>
          <img className="teach-photo__img" src={photo} alt={alt} />
        </Modal>
      )}
    </>
  );
}
