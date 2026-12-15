import { useState } from "react";
import { BarChart3, Info, Lock, ScanFace, Trash2 } from "lucide-react";
import { Button, Card } from "@/shared/ui";
import CheckInFact from "@/features/checkin/CheckInFact";
import { ACCURACY_NOTE, CHECK_SECONDS, DOWNLOAD_NOTE, NEVER_CHANGES } from "./copy";
import ScreenHeading from "./ScreenHeading";

// The first screen (Figma 469:1756): what the face check does and keeps, and its own tick, separate
// from the Terms. Turn on stays off until the box is ticked. The tick is not remembered: it is only
// ever asked once, and withdrawing starts this screen over.
export default function ConsentScreen({ busy, error, onTurnOn, onNotNow, local = false }) {
  const [agreed, setAgreed] = useState(false);

  return (
    <>
      <ScreenHeading icon={ScanFace} eyebrow="Face check · optional" title="Add a quick face check?">
        A second, optional reading next to your check-in. It looks at how tense your face seems over {CHECK_SECONDS} seconds.
      </ScreenHeading>
      <Card className="checkin-card">
        <CheckInFact icon={Lock} title="Stays on this device">
          Your camera picture is read here, in your browser. It is never uploaded and never saved.
        </CheckInFact>
        <CheckInFact icon={BarChart3} tone="good" title="Only numbers are kept">
          We keep one tension number, a blink rate, a quality number and the time. No picture, no video.
        </CheckInFact>
        <CheckInFact icon={Info} tone="watch" title="An estimate, not a diagnosis">
          {ACCURACY_NOTE} {NEVER_CHANGES}
        </CheckInFact>
        <CheckInFact icon={Trash2} title="You stay in control">
          {local ? "Delete a reading on the result screen. Leaving this page clears the readings." : "Turn it off or delete your readings any time in Settings, under Privacy."}
        </CheckInFact>
      </Card>
      <label className="fc-agree">
        <input type="checkbox" checked={agreed} disabled={busy} onChange={(event) => setAgreed(event.target.checked)} />
        <span>I agree to a face check on this device.</span>
      </label>
      <p className="checkin-notes">{DOWNLOAD_NOTE}</p>
      {error && <p className="checkin-error" role="alert">{error}</p>}
      <div className="checkin-actions">
        <Button disabled={!agreed} busy={busy} onClick={onTurnOn}>Turn on face check</Button>
        <Button variant="ghost" disabled={busy} onClick={onNotNow}>Not now</Button>
      </div>
    </>
  );
}
