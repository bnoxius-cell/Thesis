import { useState } from "react";
import { useNavigate } from "react-router-dom";
import FaceCheckHeader from "@/shared/ui/FaceCheckHeader";
import { Button, Card } from "@/shared/ui";

// Illustrative values only. This page never starts the camera or writes readings.
const examples = [
  [82, 24], [73, 35], [91, 12], [78, 42],
  [87, 19], [69, 29], [84, 8], [76, 31],
  [8, 10], [14, 9], [6, 4], [11, 15],
];

export default function ScoreExamples() {
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [first, second] = examples[index];

  function move(step) {
    setIndex((current) => (current + step + examples.length) % examples.length);
  }

  return (
    <div className="checkin">
      <FaceCheckHeader individual onPrevious={() => move(-1)} onNext={() => move(1)}>
        <Button variant="ghost" onClick={() => navigate("/wellbeing")}>Exit</Button>
      </FaceCheckHeader>
      <div className="checkin-main">
        <div className="checkin-column fc-column">
          <Card className="checkin-card fc-side" aria-live="polite">
            <h1 className="checkin-card__title">Simulated facial tension scores</h1>
            <p>Illustrative values only. No camera data was used.</p>
            <p>First reading <strong>{first}/100</strong></p>
            <p>Second reading <strong>{second}/100</strong></p>
            <p>{index < 8 ? "High to lower tension" : "Low tension in both readings"}</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
