import { useState } from "react";
import { Segment } from "@/shared/ui";
import Page from "@/app/shell/Page";
import AdminsCard from "./AdminsCard";
import FacultyCard from "./FacultyCard";
import ActivityCard from "./ActivityCard";
import AdminTiles from "./AdminTiles";
import AverageScoresCard from "./AverageScoresCard";
import DownloadCsvButton from "./DownloadCsvButton";
import EffectivenessCard from "./EffectivenessCard";
import HeatmapCard from "./HeatmapCard";
import UsageCard from "./UsageCard";
import WeeklyCards from "./WeeklyCards";
import { AdminError, AdminSkeleton } from "./AdminStates";
import useAdminOverview from "./useAdminOverview";
import "./admin.css";

const RANGES = [
  { value: "12w", label: "12 weeks" },
  { value: "26w", label: "26 weeks" },
];

// The admin dashboard (Figma 42-AD-1 desktop 460:1832, phone 460:2285; states 42-AD-2). Anonymous totals
// only: the API sends no names, ids or emails, and an average only for a finished week with enough people.
// Admins reach it from the avatar menu; anyone else gets the not-found page (RequireAdmin).
export default function AdminPage() {
  const [range, setRange] = useState("12w");
  const { status, data, reload } = useAdminOverview(range);

  return (
    <Page title="Admin">
      <div className="admin">
        <div className="admin-toolbar">
          <p className="admin-toolbar__intro">Anonymous totals for everyone using the app. No names and no per-person data.</p>
          <div className="admin-toolbar__tools">
            <Segment label="Time range" options={RANGES} value={range} onChange={setRange} />
            <DownloadCsvButton range={range} />
          </div>
        </div>
        {status === "loading" && <AdminSkeleton />}
        {status === "failed" && <AdminError onRetry={reload} />}
        {(status === "ready" || status === "refreshing") && (
          <div className="admin-stack" aria-busy={status === "refreshing"} data-refreshing={status === "refreshing" || undefined}>
            <AdminTiles totals={data.totals} />
            <EffectivenessCard effectiveness={data.effectiveness} effectMinDays={data.effectMinDays} minGroup={data.minGroup} />
            <ActivityCard daily={data.daily} />
            <WeeklyCards weekly={data.weekly} />
            <AverageScoresCard weekly={data.weekly} minGroup={data.minGroup} />
            <div className="admin-row admin-row--top">
              <UsageCard weekly={data.weekly} usageLabels={data.usageLabels} />
              <HeatmapCard heatmap={data.heatmap} minGroup={data.minGroup} />
            </div>
          </div>
        )}
        <AdminsCard />
        <FacultyCard />
      </div>
    </Page>
  );
}
