import { HorizontalBars } from "@/shared/ui/charts";
import AdminCard from "./AdminCard";
import { usageRows } from "./adminChartData";

// One row per thing students do, named by the API (usageLabels), added up over the weeks on screen.
export default function UsageCard({ weekly, usageLabels }) {
  return (
    <AdminCard title="Feature use" subtitle={`Made, added or sent in the last ${weekly.length} weeks`}>
      <HorizontalBars rows={usageRows(weekly, usageLabels)} />
    </AdminCard>
  );
}
