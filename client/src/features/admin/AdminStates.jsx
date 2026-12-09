import { CircleAlert } from "lucide-react";
import { Button, Skeleton } from "@/shared/ui";

const BLOCK_HEIGHTS = ["220px", "190px", "260px"];

// The page while nothing has arrived yet (Figma 42-AD-2 loading): the same blocks the numbers will fill.
export function AdminSkeleton() {
  return (
    <div className="admin-skeleton" role="status" aria-label="Loading the admin numbers">
      <div className="admin-tiles">
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="admin-skeleton__block" height="116px" />)}
      </div>
      {BLOCK_HEIGHTS.map((height) => <Skeleton key={height} className="admin-skeleton__block" height={height} />)}
    </div>
  );
}

// Shown in place of the numbers when they couldn't load (Figma 42-AD-2 error).
export function AdminError({ onRetry }) {
  return (
    <div className="admin-error" role="alert">
      <CircleAlert size={20} aria-hidden="true" />
      <p>Couldn't load the admin numbers. Nothing is lost. Check your connection and try again.</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>
    </div>
  );
}
