import { ChartLegend, Heatmap, TooFewCell } from "@/shared/ui/charts";
import AdminCard from "./AdminCard";
import { HEATMAP_PARTS, hasHeatmap, heatmapRows } from "./adminChartData";

// "When people are active" (Figma 42-AD-1 460:2221). Built from what the app already stores with a time
// (check-ins, tasks, messages, files and the like), over the finished weeks; nothing extra is recorded.
export default function HeatmapCard({ heatmap, minGroup }) {
  const { weeks, people } = heatmap;
  return (
    <AdminCard
      title="When people are active"
      subtitle={`People who did something in the app, last ${weeks} finished weeks, Manila time. Darker means more people. Cells under ${minGroup} people are hidden.`}
    >
      {hasHeatmap(people) ? (
        <>
          <Heatmap label={`People active by weekday and part of the day, last ${weeks} finished weeks`} columns={HEATMAP_PARTS} rows={heatmapRows(people, minGroup)} />
          <ChartLegend
            items={[
              { label: "Fewer", mark: "bar", tone: "accent-low" },
              { label: "More", mark: "bar" },
              { label: `Under ${minGroup}: hidden`, mark: "hidden" },
            ]}
          />
          <p className="admin-card__note">Morning is 6 to 12, afternoon 12 to 6, evening 6 to midnight, night midnight to 6.</p>
        </>
      ) : (
        <TooFewCell minGroup={minGroup} />
      )}
    </AdminCard>
  );
}
