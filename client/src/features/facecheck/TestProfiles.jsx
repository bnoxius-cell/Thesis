import { useState } from "react";
import { Button, Card } from "@/shared/ui";
import CameraPreview from "./CameraPreview";
import FailureScreen from "./FailureScreen";
import LoadingScreen from "./LoadingScreen";
import { createProfiles, advanceProfile, comparePair } from "./testProfileHistory";

function PictureResults({ first, second }) {
  const change = second && second.tension - first.tension;
  return (
    <Card className="checkin-card" role="status">
      <h1 className="checkin-card__title">{second ? "Both pictures complete" : "First picture result"}</h1>
      <p>Facial tension estimate</p>
      <p>Picture 1: <strong>{first.tension}/100</strong></p>
      {second ? (
        <>
          <p>Picture 2: <strong>{second.tension}/100</strong></p>
          <p>{comparePair(first, second)} compared with picture 1 ({change > 0 ? "+" : ""}{change} points).</p>
        </>
      ) : (
        <p>This score is the baseline for picture 2.</p>
      )}
      <p>These scores estimate facial expression only. They do not measure stress directly.</p>
    </Card>
  );
}

export default function TestProfiles({ check, camera, onLeave }) {
  const [session, setSession] = useState(createProfiles);
  const { index, histories } = session;
  const history = histories[index];
  const { status, reading, start, stop, takePicture } = check;
  const [first, second] = reading ? [...history, reading] : history;
  const preview = status === "preview";

  function move(next) {
    stop();
    setSession((current) => advanceProfile(current, reading, next));
    if (!next) start();
  }

  return (
    <>
      <div className="fc-test-bar">
        <div aria-live="polite">
          <p className="fc-side__label">Test mode</p>
          <strong>Account {index + 1} of {histories.length}</strong>
        </div>
        <Button variant="secondary" onClick={() => move(true)}>Next account</Button>
      </div>
      <CameraPreview videoRef={check.videoRef} live={preview} />
      {(status === "idle" || reading) && first && <PictureResults first={first} second={second} />}
      {!second && status === "idle" && !camera && (
        <FailureScreen failure="no-camera" backLabel="Exit test" onLeave={onLeave} />
      )}
      {!second && status === "idle" && camera && (
        <>
          <Card className="checkin-card">
            <h1 className="checkin-card__title">Picture {first ? 2 : 1} of 2</h1>
            <p>Use the same person for both pictures. The first gives a facial tension score. The second shows how it changed.</p>
            <p>Only scores stay in this tab. Exiting or refreshing clears all 12 accounts. No pictures are saved.</p>
          </Card>
          <Button onClick={start}>I agree, open camera</Button>
        </>
      )}
      {(status === "loading" || status === "starting") && (
        <LoadingScreen asking={status === "starting"} onCancel={stop} />
      )}
      {preview && (
        <div className="checkin-actions">
          <Button onClick={takePicture}>Take picture {history.length + 1} of 2</Button>
          <Button variant="ghost" onClick={stop}>Cancel</Button>
        </div>
      )}
      {status === "analyzing" && <p role="status">Analyzing picture...</p>}
      {status === "failed" && (
        <FailureScreen failure={check.failure} onRetry={start} backLabel="Exit test" onLeave={onLeave} />
      )}
      {reading && !second && <Button onClick={() => move(false)}>Open camera for picture 2</Button>}
    </>
  );
}
