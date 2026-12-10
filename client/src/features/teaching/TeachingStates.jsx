import { CircleAlert } from "lucide-react";
import { Button, Skeleton } from "@/shared/ui";

// What a faculty page shows while it loads.
export function TeachingSkeleton() {
  return (
    <div className="teach-stack" role="status" aria-label="Loading">
      <Skeleton className="teach-skeleton" height="116px" />
      <Skeleton className="teach-skeleton" height="240px" />
    </div>
  );
}

// Shown instead of a page's content when it couldn't load: the server's plain message and a retry.
export function LoadError({ message, onRetry }) {
  return (
    <div className="teach-error" role="alert">
      <CircleAlert size={20} aria-hidden="true" />
      <p>{message}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>
    </div>
  );
}
