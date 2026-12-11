import { useEffect, useRef, useState } from "react";
import { Button, Modal } from "@/shared/ui";
import { attachCamera, detachCamera, openCamera, stopCamera } from "@/features/facecheck";
import "./teaching.css";

// As large as the webcam gives, since faces in a class photo are small. "environment" is only a
// preference: a computer with one webcam uses that one.
const CONSTRAINTS = {
  audio: false,
  video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
};

const PROBLEMS = {
  denied: "Your browser has blocked the camera for this site. Allow it from the address bar and try again, or choose a photo from your device.",
  "no-camera": "We couldn't find a camera. Choose a photo from your device instead.",
  "camera-busy": "Another app or tab may be using your camera. Close it and try again.",
};
const OTHER_PROBLEM = "The camera couldn't start. Try again, or choose a photo from your device.";

// Computers ignore a file input's `capture`, so "Take photo" uses the camera here. The camera is on only
// while this dialog is open, and the shot goes straight to `onFile`, like a picked file.
export default function CameraDialog({ onFile, onClose }) {
  const video = useRef(null);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const element = video.current;
    let stream = null;
    (async () => {
      try {
        stream = await openCamera(controller.signal, CONSTRAINTS);
        await attachCamera(element, stream);
        if (!controller.signal.aborted) setReady(true);
      } catch (error) {
        if (!controller.signal.aborted) setProblem(PROBLEMS[error.reason] ?? OTHER_PROBLEM);
      }
    })();
    return () => {
      controller.abort();
      stopCamera(stream);
      detachCamera(element);
    };
  }, []);

  const shoot = () => {
    const canvas = document.createElement("canvas");
    canvas.width = video.current.videoWidth;
    canvas.height = video.current.videoHeight;
    canvas.getContext("2d").drawImage(video.current, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return setProblem(OTHER_PROBLEM);
      onClose();
      onFile(new File([blob], "class-photo.jpg", { type: "image/jpeg" }));
    }, "image/jpeg", 0.92);
  };

  return (
    <Modal
      sheet
      title="Take a photo"
      className="teach-photo"
      onClose={onClose}
      actions={(close) => (
        <>
          <Button variant="ghost" onClick={close}>Cancel</Button>
          {!problem && <Button onClick={shoot} disabled={!ready}>Capture</Button>}
        </>
      )}
    >
      {problem && <p className="classroom-dialog-error" role="alert">{problem}</p>}
      {!problem && <video ref={video} className="teach-photo__img" muted playsInline />}
    </Modal>
  );
}
