import { ChartColumn, CircleAlert } from "lucide-react";
import { Button, EmptyState, Skeleton } from "@/shared/ui";
import useCheckInTarget from "./useCheckInTarget";

// Loading (Figma 462:1441): the shapes the numbers and charts will fill.
export function ProgressSkeleton() {
  return (
    <div className="progress-skeleton" role="status" aria-label="Loading your progress">
      {[0, 1, 2].map((i) => <Skeleton key={i} className="progress-skeleton__block" height="44px" />)}
      <Skeleton className="progress-skeleton__block" height="160px" />
    </div>
  );
}

// The report couldn't load (Figma 462:1515).
export function ProgressError({ onRetry }) {
  return (
    <div className="progress-error" role="alert">
      <CircleAlert size={20} aria-hidden="true" />
      <p>Couldn't load your progress. Your check-ins are safe. Try again.</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>
    </div>
  );
}

// Nothing to compare at all yet (Figma 462:3673).
export function ProgressEmpty({ user, now }) {
  const checkIn = useCheckInTarget(user, now);
  return (
    <EmptyState
      className="progress-empty"
      icon={ChartColumn}
      titleAs="h3"
      title="Your progress will show here"
      actions={<Button variant="secondary" {...checkIn}>Check in</Button>}
    >
      Do a check-in and add a few tasks. After two check-ins you'll see whether things are getting lighter.
    </EmptyState>
  );
}
