import { useRef } from "react";
import { Button, Card } from "@/shared/ui";
import "./teaching.css";

// The tips and the two ways to give a photo. "Take photo" opens the rear camera at full resolution where
// the device has one; "Choose from device" the gallery or files. The input is emptied as soon as the file
// is read, so nothing holds on to it.
export default function PhotoPick({ tips, privacy, onFile }) {
  const camera = useRef(null);
  const gallery = useRef(null);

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
          <Button onClick={() => camera.current.click()}>Take photo</Button>
          <Button variant="secondary" onClick={() => gallery.current.click()}>Choose from device</Button>
        </div>
        <input ref={camera} type="file" accept="image/*" capture="environment" onChange={read} className="sr-only" tabIndex={-1} aria-hidden="true" />
        <input ref={gallery} type="file" accept="image/*" onChange={read} className="sr-only" tabIndex={-1} aria-hidden="true" />
      </Card>
      <p className="classroom-meta">{privacy}</p>
    </>
  );
}
