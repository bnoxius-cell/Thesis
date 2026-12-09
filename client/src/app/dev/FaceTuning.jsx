import { useCallback, useRef, useState } from "react";
import { Button, Segment } from "@/shared/ui";
import { useFaceCheck } from "@/features/facecheck";
import { countBlinks, expressionTension } from "@/features/facecheck/engine/faceSignal";
import Section from "./Section";
import "./ui-specimen.css";

const DURATIONS = [
  { value: 20_000, label: "20 s" },
  { value: 60_000, label: "60 s" },
];

const fixed = (value, places = 2) => (Number.isFinite(value) ? value.toFixed(places) : "-");

// Live face check numbers for tuning faceSignal.js on real faces. Development only: AppRoutes
// mounts it at /dev/face. Nothing here is saved or sent.
export default function FaceTuning() {
  const samplesRef = useRef([]);
  const [live, setLive] = useState(null);
  const [durationMs, setDurationMs] = useState(DURATIONS[0].value);

  const onSample = useCallback((sample) => {
    const samples = samplesRef.current;
    samples.push(sample);
    setLive({
      sample,
      fps: samples.length / Math.max(sample.at / 1000, 0.001),
      blinks: countBlinks(samples),
    });
  }, []);

  const { status, progress, hint, reading, failure, videoRef, start, stop } = useFaceCheck({ durationMs, onSample });

  const begin = () => {
    samplesRef.current = [];
    setLive(null);
    start();
  };

  const running = ["starting", "loading", "sampling"].includes(status);
  const face = live?.sample.face;
  const rows = [
    ["Frames a second", fixed(live?.fps, 1)],
    ["Brightness (0-255)", fixed(live?.sample.luma, 0)],
    ["Face found", live ? String(Boolean(face)) : "-"],
    ["Eye openness", fixed(face?.eyeOpenness, 3)],
    ["Blinks so far", live?.blinks ?? "-"],
    ["Frame tension (0-1)", face ? fixed(expressionTension(face.expressions)) : "-"],
    ...Object.entries(face?.expressions ?? {}).map(([name, probability]) => [name, fixed(probability)]),
  ];

  return (
    <main id="main" className="specimen">
      <h1>Face check tuning</h1>

      <Section title="Camera">
        <video ref={videoRef} className="specimen-video" width="320" height="240" />
        <div className="specimen-stack">
          <Segment label="Length" options={DURATIONS} value={durationMs} onChange={setDurationMs} />
          <Button onClick={running ? stop : begin}>{running ? "Stop" : "Start"}</Button>
          <p>Status: {status} {failure && `(${failure})`}</p>
          <p>Progress: {Math.round(progress * 100)}%, hint: {hint ?? "-"}</p>
        </div>
      </Section>

      <Section title="This frame">
        <dl>
          {rows.map(([name, value]) => (
            <div key={name}><dt>{name}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      </Section>

      <Section title="Reading">
        <pre>{reading ? JSON.stringify(reading, null, 2) : "-"}</pre>
      </Section>
    </main>
  );
}
