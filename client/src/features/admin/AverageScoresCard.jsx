import { ChartLegend, TooFewCell, TrendChart } from "@/shared/ui/charts";
import AdminCard from "./AdminCard";
import { hasAverage, weeklyPoints } from "./adminChartData";

const peopleDetail = (measure) => (row) => [{ label: "People", value: row[measure].people }];
const oneDecimal = (value) => value.toFixed(1);

// The two measures' scales differ, so each gets its own chart, one above the other on the same weeks.
const MEASURES = [
  { key: "pss", heading: "Stress (PSS-10), lower is better", label: "Average stress (PSS-10) by week", series: "Average stress", max: 40, tone: "accent", height: 100 },
  { key: "who", heading: "Wellbeing (WHO-5), higher is better", label: "Average wellbeing (WHO-5) by week", series: "Average wellbeing", max: 100, tone: "good", height: 140 },
];

export default function AverageScoresCard({ weekly, minGroup }) {
  const shown = MEASURES.filter(({ key }) => hasAverage(weekly, key));
  const upperChart = shown[0]?.key;

  return (
    <AdminCard
      title="Average scores by week"
      subtitle={`Weeks with fewer than ${minGroup} people checking in are left out. The week in progress never shows an average.`}
    >
      {shown.length === 0 && <TooFewCell minGroup={minGroup} />}
      {shown.length > 0 && MEASURES.map(({ key, heading, label, series, max, tone, height }) => (
        <div key={key} className="admin-measure">
          <h3 className="admin-measure__heading">{heading}</h3>
          {hasAverage(weekly, key) ? (
            <TrendChart
              points={weeklyPoints(weekly, (row) => row[key].average, peopleDetail(key))}
              label={label}
              seriesLabel={series}
              max={max}
              tone={tone}
              height={height}
              xLabels={key !== upperChart || shown.length === 1}
              format={oneDecimal}
            />
          ) : (
            <TooFewCell minGroup={minGroup} />
          )}
        </div>
      ))}
      {shown.length > 0 && (
        <ChartLegend
          items={[
            { label: "Stress average", mark: "circle" },
            { label: "Wellbeing average", mark: "square", tone: "good" },
            { label: `Gap: fewer than ${minGroup} people`, mark: "gap" },
          ]}
        />
      )}
    </AdminCard>
  );
}
