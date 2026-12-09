import { Button, Card } from "@/shared/ui";
import ScreenHeading from "./ScreenHeading";
import { failureCopy } from "./failureCopy";

// A check that ended without a reading (Figma 469:2668 to 469:2742, and the blocked camera in 469:1946).
// Nothing was saved, and every screen says so. `failure` is the code from failureCopy.js. A screen with
// no retry has only the way back, named by `backLabel`.
export default function FailureScreen({ failure, backLabel, onRetry, onLeave }) {
  const { icon, eyebrow = "Nothing was saved", title, lead, steps, retry, skip = "Skip" } = failureCopy(failure);

  return (
    <>
      <ScreenHeading icon={icon} tone="watch" eyebrow={eyebrow} title={title}>{lead}</ScreenHeading>
      {steps && (
        <Card className="checkin-card">
          <h2 className="checkin-card__title">To allow the camera</h2>
          <ol className="fc-steps">
            {steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </Card>
      )}
      <div className="checkin-actions">
        {retry ? (
          <>
            <Button onClick={onRetry}>{retry}</Button>
            <Button variant="ghost" onClick={onLeave}>{skip}</Button>
          </>
        ) : (
          <Button onClick={onLeave}>{backLabel}</Button>
        )}
      </div>
    </>
  );
}
