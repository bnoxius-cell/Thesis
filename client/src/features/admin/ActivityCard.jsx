import { TrendChart } from "@/shared/ui/charts";
import AdminCard from "./AdminCard";
import { dailyPoints } from "./adminChartData";

export default function ActivityCard({ daily }) {
  return (
    <AdminCard title="Active people per day" subtitle={`Last ${daily.length} days. Today is still counting.`}>
      <TrendChart
        points={dailyPoints(daily)}
        label={`Active people per day, last ${daily.length} days`}
        seriesLabel="Active people"
        height={200}
        area
        partialLast
      />
    </AdminCard>
  );
}
