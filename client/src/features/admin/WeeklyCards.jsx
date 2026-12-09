import { ChartLegend, WeeklyBars } from "@/shared/ui/charts";
import AdminCard from "./AdminCard";
import { weeklyPoints } from "./adminChartData";

const LEGEND = [
  { label: "Per week", mark: "bar" },
  { label: "This week so far", mark: "bar-so-far" },
];

// Sign-ups and check-ins per week, side by side. Each has its own y-axis, so they are two charts, not one with two scales.
export default function WeeklyCards({ weekly }) {
  const weeks = weekly.length;
  return (
    <div className="admin-row">
      <AdminCard title="Sign-ups per week" subtitle={`New accounts, ${weeks} weeks`}>
        <WeeklyBars
          points={weeklyPoints(weekly, (row) => row.signUps)}
          label={`Sign-ups per week, last ${weeks} weeks`}
          seriesLabel="Sign-ups"
        />
        <ChartLegend items={LEGEND} />
      </AdminCard>
      <AdminCard title="Check-ins per week" subtitle="PSS-10 and WHO-5 together">
        <WeeklyBars
          points={weeklyPoints(
            weekly,
            (row) => row.pss.count + row.who.count,
            (row) => [{ label: "PSS-10", value: row.pss.count }, { label: "WHO-5", value: row.who.count }],
          )}
          label={`Check-ins per week, last ${weeks} weeks`}
          seriesLabel="Check-ins"
        />
        <ChartLegend items={LEGEND} />
      </AdminCard>
    </div>
  );
}
