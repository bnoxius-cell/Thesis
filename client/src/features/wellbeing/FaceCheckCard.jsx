import { useLocation } from "react-router-dom";
import { ScanFace } from "lucide-react";
import { Button, Card, Skeleton } from "@/shared/ui";
import { daysAgoText } from "@/shared/lib/dates";
import { hasFaceConsent } from "@/shared/api/face";
import {
  CHECK_SECONDS,
  COMPARISON_WORDS,
  FACE_CHECK_PATH,
  REPORT_PATH,
  compareToUsual,
  hasCamera,
  useFaceReadings,
} from "@/features/facecheck";
import "./checkin-cards.css";

// How many readings the little bars show.
const BARS = 5;
// Bar heights in px: a reading of 0 is the shortest bar, 100 the tallest, in the 40px strip.
const barHeight = (tension) => Math.round(10 + tension * 0.3);

// The last readings, oldest to newest, the newest in the accent. The height is the tension number;
// the words above say what it means, so the bars are only a feel for the direction.
function Bars({ readings }) {
  return (
    <div className="wellbeing-face__bars" role="img" aria-label={`Your last ${readings.length} face checks, oldest to newest`}>
      {readings.map((reading, index) => (
        <span
          key={reading.createdAt}
          className="wellbeing-face__bar"
          data-latest={index === readings.length - 1 || undefined}
          style={{ "--bar": `${barHeight(reading.tension)}px` }}
        />
      ))}
    </div>
  );
}

// The face check next to PSS-10 and WHO-5 (Figma 470:2158, 470:2207): the last reading in words against
// the student's own usual, or an invitation. A separate, optional reading that never changes the two
// scores or the workload score, and the card says so. Not shown where the browser has no camera API.
export default function FaceCheckCard({ user, now }) {
  const camera = hasCamera();
  const { pathname, search, hash } = useLocation();
  const { status, readings, reload } = useFaceReadings({ limit: BARS, enabled: camera && hasFaceConsent(user) });
  if (!camera) return null;

  const latest = readings[0];
  const tried = status === "ready" && latest;
  const comparison = tried ? compareToUsual(latest, readings.slice(1)) : null;

  return (
    <Card as="article" className="wellbeing-checkin" aria-labelledby="wellbeing-face">
      <header className="wellbeing-checkin__head">
        <span className="wellbeing-chip" aria-hidden="true"><ScanFace size={20} /></span>
        <div className="wellbeing-checkin__titles">
          <h3 id="wellbeing-face" className="wellbeing-section-title">Face check</h3>
          <p className="wellbeing-checkin__subtitle">On this device, optional</p>
        </div>
      </header>

      {status === "loading" && (
        <div role="status" aria-label="Loading your face checks">
          <Skeleton height="26px" />
        </div>
      )}
      {status === "failed" && <p className="wellbeing-checkin__subtitle" role="status">We couldn't load your face checks.</p>}
      {tried && (
        <>
          <div className="wellbeing-checkin__words">
            <p className="wellbeing-checkin__headline">
              {comparison.kind === "learning" ? "Learning your usual" : COMPARISON_WORDS[comparison.kind].headline}
            </p>
            <p className="wellbeing-checkin__subtitle">Checked {daysAgoText(latest.createdAt, now).toLowerCase()}</p>
          </div>
          <Bars readings={[...readings].reverse()} />
          <p className="wellbeing-checkin__subtitle">Last {readings.length} face checks. An estimate, not a diagnosis.</p>
        </>
      )}
      {!tried && status !== "loading" && status !== "failed" && (
        <div className="wellbeing-checkin__words">
          <p className="wellbeing-checkin__headline">Not tried yet</p>
          <p className="wellbeing-checkin__body">
            A {CHECK_SECONDS} second reading from your camera, kept on this device. It sits next to your scores and never changes them.
          </p>
        </div>
      )}

      {status === "failed" ? (
        <Button variant="secondary" onClick={reload}>Try again</Button>
      ) : (
        <div className="wellbeing-checkin__actions">
          <Button variant="secondary" to={FACE_CHECK_PATH} state={{ from: pathname + search + hash }}>
            {tried ? "Face check again" : "Try a face check"}
          </Button>
          {tried && <Button variant="ghost" to={REPORT_PATH} state={{ from: pathname + search + hash }}>Report</Button>}
        </div>
      )}
    </Card>
  );
}
