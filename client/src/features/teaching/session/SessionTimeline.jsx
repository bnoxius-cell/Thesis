import { useId } from "react";
import { Card } from "@/shared/ui";
import { TrendChart } from "@/shared/ui/charts";
import { timeline } from "./sessionReport";
import { TIMELINE_SERIES, chartPoints } from "./sessionReportCopy";

const percent = (value) => `${value}%`;

// Three charts over one x-axis (the lowest one names the times). `onPick(seconds)`, when given, is called
// with the recorded time of the chosen point.
export default function SessionTimeline({ session, onPick }) {
  const id = useId();
  const series = timeline(session.samples, session.seconds);
  return (
    <Card as="section" className="classroom-card teach-session-card" aria-labelledby={id}>
      <h2 id={id} className="teach-session-title">Through the session</h2>
      {TIMELINE_SERIES.map(({ key, label, tone, height }, i) => {
        const points = chartPoints(series[key], session.startedAt);
        return (
          <div key={key} className="teach-report__chart">
            <p className="classroom-text">{label}</p>
            <TrendChart
              points={points}
              label={label}
              seriesLabel={label}
              tone={tone}
              max={100}
              height={height}
              xLabels={i === TIMELINE_SERIES.length - 1}
              format={percent}
              onPick={onPick && ((index) => onPick(points[index].t))}
            />
          </div>
        );
      })}
    </Card>
  );
}
