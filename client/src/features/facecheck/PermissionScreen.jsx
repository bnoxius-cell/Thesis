import { Camera, Check, Clock, SunDim } from "lucide-react";
import { Button, Card } from "@/shared/ui";
import CheckInFact from "@/features/checkin/CheckInFact";
import { CHECK_SECONDS } from "./copy";
import ScreenHeading from "./ScreenHeading";

// Before the browser asks for the camera (Figma 469:1894): what to answer and how to sit, so its own
// question isn't a surprise. Skipped when the browser already has an answer for this site.
export default function PermissionScreen({ onStart, onNotNow }) {
  return (
    <>
      <ScreenHeading icon={Camera} eyebrow="One more step" title="We'll ask to use your camera">
        Your browser shows its own question next. Choose Allow so the check can see your face. The light on your camera goes off the moment you leave.
      </ScreenHeading>
      <Card className="checkin-card">
        <CheckInFact icon={Check} title="Choose Allow">Only for this visit. You can change it later in your browser.</CheckInFact>
        <CheckInFact icon={SunDim} title="Face a light">Sit so a window or lamp lights your face evenly.</CheckInFact>
        <CheckInFact icon={Clock} title={`Hold still for ${CHECK_SECONDS} seconds`}>
          Look at the screen and breathe normally.
        </CheckInFact>
      </Card>
      <div className="checkin-actions">
        <Button onClick={onStart}>Open the camera</Button>
        <Button variant="ghost" onClick={onNotNow}>Not now</Button>
      </div>
    </>
  );
}
