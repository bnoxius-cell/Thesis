import { useState } from "react";
import { ScanFace } from "lucide-react";
import { Button, Chip } from "@/shared/ui";
import { CHECK_SECONDS, FACE_CHECK_PATH, useHasCamera } from "@/features/facecheck";

// "Want a quick face check too?" under a check-in result (Figma 469:2864): optional, and Try and Skip
// weigh the same. Try opens the face check linked to the check-in that was just saved (`id`), and
// carries the score so the result can show the two side by side. Hidden on a device with no camera.
export default function FaceCheckOffer({ kind, id, score, onSkip }) {
  const camera = useHasCamera();
  const [skipped, setSkipped] = useState(false);
  if (!camera || !id || skipped) return null;

  const skip = () => {
    setSkipped(true);
    onSkip?.();
  };

  return (
    <section className="checkin-offer" aria-labelledby="checkin-offer-title">
      <div className="checkin-offer__head">
        <span className="checkin-offer__icon" aria-hidden="true"><ScanFace size={22} /></span>
        <div className="checkin-offer__text">
          <p className="checkin-offer__title">
            <span id="checkin-offer-title">Want a quick face check too?</span>
            <Chip tone="neutral">Optional</Chip>
          </p>
          <p className="checkin-offer__body">
            About {CHECK_SECONDS} seconds with your camera. The picture stays on your device and only a few numbers are kept. It never changes your score.
          </p>
        </div>
      </div>
      <div className="checkin-actions">
        <Button variant="secondary" to={`${FACE_CHECK_PATH}?kind=${kind}&id=${encodeURIComponent(id)}`} state={{ from: "/wellbeing", score }}>
          Try a face check
        </Button>
        <Button variant="secondary" onClick={skip}>Skip</Button>
      </div>
    </section>
  );
}
