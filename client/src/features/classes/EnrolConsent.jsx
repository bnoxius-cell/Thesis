import { useState } from "react";
import { Button, Card, CheckRow, FocusHeading } from "@/shared/ui";
import { ADULT_TICK, AGREE_TICK, CONSENT_POINTS, CONSENT_TITLE } from "./copy";

// What enrolling does and deletes, with the two required ticks (Figma 44-ST-2a 486:3592). The ticks are not
// remembered: the camera opens only from here, so every enrolment is agreed to afresh.
export default function EnrolConsent({ onAgree, onNotNow }) {
  const [adult, setAdult] = useState(false);
  const [agreed, setAgreed] = useState(false);

  return (
    <>
      <FocusHeading className="classroom-heading">{CONSENT_TITLE}</FocusHeading>
      <Card className="classroom-card">
        {CONSENT_POINTS.map((point) => <p key={point} className="classroom-lead">{point}</p>)}
        <div className="enrol-ticks">
          <CheckRow checked={adult} onChange={(event) => setAdult(event.target.checked)}>{ADULT_TICK}</CheckRow>
          <CheckRow checked={agreed} onChange={(event) => setAgreed(event.target.checked)}>{AGREE_TICK}</CheckRow>
        </div>
        <div className="classroom-actions">
          <Button disabled={!adult || !agreed} onClick={onAgree}>Open camera</Button>
          <Button variant="ghost" onClick={onNotNow}>Not now</Button>
        </div>
      </Card>
    </>
  );
}
