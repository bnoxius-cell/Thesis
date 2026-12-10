import { ProgressEmpty, ProgressError, ProgressSkeleton } from "./ProgressStates";
import { hasNoData } from "./progressWords";

// What both progress screens do around their report: loading, error and nothing yet, and the previous
// range staying on screen, a little quieter, until the next one arrives. `report` is useProgress's answer;
// `children(data)` draws it.
export default function ProgressContent({ report, user, now, children }) {
  const { status, data, reload } = report;
  if (status === "loading") return <ProgressSkeleton />;
  if (status === "failed") return <ProgressError onRetry={reload} />;
  return (
    <div className="progress-content" aria-busy={status === "refreshing"} data-refreshing={status === "refreshing" || undefined}>
      {hasNoData(data) ? <ProgressEmpty user={user} now={now} /> : children(data)}
    </div>
  );
}
