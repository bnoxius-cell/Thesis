import { Info } from "lucide-react";
import { TrendChart } from "@/shared/ui/charts";
import { MEASURES, chartPoints, emptyChartText, soFarNote, unitNoun } from "./progressWords";

// The three small charts on the same buckets (Figma 42-PG-1, 42-PG-2). With `sharedAxis` only the lowest
// chart carries the x labels. Check-ins are taken now and then, so their dots are joined; a workload week
// with no reading stays a gap.
export default function ProgressCharts({ data, height, labelledHeight = height, sharedAxis = false }) {
  const charts = MEASURES.map((measure) => ({ measure, emptyText: emptyChartText(measure, data) }));
  const lowest = charts.filter((chart) => !chart.emptyText).at(-1)?.measure;
  const note = soFarNote(data);

  return (
    <div className="progress-charts">
      {charts.map(({ measure, emptyText }) => {
        const labelled = !sharedAxis || measure === lowest;
        const isLoad = measure.key === "load";
        return (
          <div key={measure.key} className="progress-chart">
            <h3 className="progress-chart__title">
              {measure.name} <span>{measure.hint}</span>
            </h3>
            {emptyText ? (
              // As tall as the chart it stands in for, so switching ranges doesn't move the page.
              <p className="progress-note" style={{ minHeight: labelled ? labelledHeight : height }}>
                <Info size={18} aria-hidden="true" />
                {emptyText}
              </p>
            ) : (
              <TrendChart
                points={chartPoints(data.buckets, measure, data.unit)}
                label={`${measure.name} by ${unitNoun(data.unit)}`}
                seriesLabel={measure.name}
                max={measure.max}
                tone={measure.tone}
                height={labelled ? labelledHeight : height}
                xLabels={labelled}
                connectGaps={!isLoad}
                partialLast={isLoad}
              />
            )}
          </div>
        );
      })}
      {note && <p className="progress-charts__note">{note}</p>}
    </div>
  );
}
