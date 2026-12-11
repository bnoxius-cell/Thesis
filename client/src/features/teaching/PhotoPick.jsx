import { useRef, useState } from "react";
import { Button, Card } from "@/shared/ui";
import { hasCamera } from "@/features/facecheck";
import CameraDialog from "./CameraDialog";
import "./teaching.css";

// The tips and the two ways to give a photo. "Take photo" opens the phone's camera app (rear camera, full
// resolution), or our own camera dialog on a computer; "Choose from device" the gallery or files. The input is emptied as soon as the file
// is read, so nothing holds on to it.
export default function PhotoPick({ tips, privacy, onFile }) {
  const camera = useRef(null);
  const gallery = useRef(null);
  const [shooting, setShooting] = useState(false);

  // A mouse or trackpad means a computer, where `capture` only opens the file picker.
  const take = () => {
    if (hasCamera() && window.matchMedia("(pointer: fine)").matches) setShooting(true);
    else camera.current.click();
  };

  const read = (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (file) onFile(file);
  };

  return (
    <>
      <Card className="classroom-card">
        <ul className="teach-points">
          {tips.map((tip) => <li key={tip}>{tip}</li>)}
        </ul>
        <div className="classroom-actions">
          <Button onClick={take}>Take photo</Button>
          <Button variant="secondary" onClick={() => gallery.current.click()}>Choose from device</Button>
        </div>
        <input ref={camera} type="file" accept="image/*" capture="environment" onChange={read} className="sr-only" tabIndex={-1} aria-hidden="true" />
        <input ref={gallery} type="file" accept="image/*" onChange={read} className="sr-only" tabIndex={-1} aria-hidden="true" />
      </Card>
      <p className="classroom-meta">{privacy}</p>
      {shooting && <CameraDialog onFile={onFile} onClose={() => setShooting(false)} />}
    </>
  );
}
