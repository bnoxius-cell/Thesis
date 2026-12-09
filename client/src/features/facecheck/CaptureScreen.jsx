import { ScanFace, SunDim } from "lucide-react";
import { Button, ProgressBar } from "@/shared/ui";
import { plural } from "@/shared/lib/plural";
import { prefersLessMotion } from "@/utils/motion";
import { CHECK_SECONDS } from "./copy";
import ScreenHeading from "./ScreenHeading";

// What the live check says about the picture, by useFaceCheck's `hint`. Before the first frame there is
// no hint yet, which reads as fine.
const HINTS = {
  ok: { icon: SunDim, tone: "ok", text: "Lighting looks good. Hold still." },
  "too-dark": { icon: SunDim, tone: "watch", text: "A bit dark. Face a window or lamp so we can see you." },
  "no-face": { icon: ScanFace, tone: "watch", text: "We can't see your face. Sit so it fills the oval." },
};

// The words above the picture (Figma 469:2209). The picture itself is CameraPreview, always mounted.
export function CaptureHeading() {
  return <ScreenHeading eyebrow="Face check" title="Look at the screen and breathe normally" />;
}

// Everything under the picture: the countdown, the lighting hint, Stop. With reduced motion the bar
// moves one step a second instead of sliding.
export function CaptureBody({ progress, hint, onStop }) {
  const secondsLeft = Math.max(1, Math.ceil((1 - progress) * CHECK_SECONDS));
  const shown = prefersLessMotion() ? Math.floor(progress * CHECK_SECONDS) / CHECK_SECONDS : progress;
  const timeLeft = `${plural(secondsLeft, "second")} left`;
  const { icon: Icon, tone, text } = HINTS[hint] ?? HINTS.ok;

  return (
    <>
      <div className="fc-progress">
        <div className="fc-progress__row">
          <span>Reading</span>
          <span>{timeLeft}</span>
        </div>
        <ProgressBar value={shown} steady label="Reading" valueText={timeLeft} />
      </div>
      <p className={`fc-hint fc-hint--${tone}`} role="status">
        <Icon size={18} aria-hidden="true" />
        <span>{text}</span>
      </p>
      <div className="checkin-actions">
        <Button variant="secondary" onClick={onStop}>Stop</Button>
      </div>
      <p className="checkin-notes">The picture is read on this device and is never saved or sent.</p>
    </>
  );
}
