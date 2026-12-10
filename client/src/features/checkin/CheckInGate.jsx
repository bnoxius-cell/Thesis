import { useEffect, useRef } from "react";
import { ClipboardCheck, Info, ShieldCheck } from "lucide-react";
import { Button, Card, CheckRow } from "@/shared/ui";
import CheckInFact from "./CheckInFact";

// The first screen of every check-in (Figma 467:1631 to 467:1837, phone 467:1896, 320 467:2000): what it
// measures, that it isn't a diagnosis, and two ticks the student has to give before Start works. The ticks
// live in useCheckIn, so they start empty on every check-in and stay ticked when Back returns here.
// Start keeps focus and clicks while locked, so a press can say why it didn't start (`notice`).
export default function CheckInGate({ questionnaire, ticks, onTick, acknowledged, notice, onStart, onExit }) {
  const { name, intro } = questionnaire;
  const firstTick = useRef(null);

  // Focus starts on the first tick, the thing to do here, also when coming back from question 1.
  useEffect(() => firstTick.current?.focus({ preventScroll: true }), []);

  return (
    <div className="checkin-column checkin-column--gate checkin-column--enter">
      <span className="checkin-icon" aria-hidden="true"><ClipboardCheck size={26} /></span>
      <header className="checkin-heading">
        <p className="checkin-eyebrow">{name} check-in</p>
        <h1 className="checkin-title">Let's check in, honestly</h1>
        <p className="checkin-lead">
          StressCare works best when it knows how things really are. Please answer as truthfully as you can and
          take your time. No answer is right or wrong, and only you see them.
        </p>
      </header>
      <Card className="checkin-card">
        <CheckInFact icon={Info} title="What it measures">{intro.measures}</CheckInFact>
        <CheckInFact icon={ShieldCheck} tone="good" title="Not a diagnosis">
          This is not a medical or psychological assessment. It only helps StressCare fit your plan, sleep
          suggestion and tips to you.
        </CheckInFact>
      </Card>
      <div className="checkin-ticks">
        <CheckRow ref={firstTick} checked={ticks.honest} onChange={(event) => onTick("honest", event.target.checked)}>
          I'll answer honestly, thinking about how things really were.
        </CheckRow>
        <CheckRow checked={ticks.notDiagnosis} onChange={(event) => onTick("notDiagnosis", event.target.checked)}>
          I understand this is not a diagnosis. It helps my plan fit me.
        </CheckRow>
      </div>
      {notice && (
        <p className="checkin-notice" role="alert">
          <Info size={18} aria-hidden="true" />
          <span>{notice}</span>
        </p>
      )}
      <div className="checkin-actions">
        <Button aria-disabled={!acknowledged} onClick={onStart}>Start</Button>
        <Button variant="ghost" onClick={onExit}>Not now</Button>
      </div>
      <div className="checkin-notes">
        {!acknowledged && <p>Start unlocks when both boxes are ticked. We ask this before every check-in.</p>}
        <p>{intro.citation} The questions, their order and the scoring are unchanged.</p>
      </div>
    </div>
  );
}
