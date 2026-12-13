import { TriangleAlert } from "lucide-react";
import { Button, Skeleton } from "@/shared/ui";

const SKELETON_WIDTHS = ["180px", "166px", "152px", "138px"];

export function AttachSkeleton({ label }) {
  return (
    <div role="status" aria-label={label}>
      {SKELETON_WIDTHS.map((width) => (
        <div key={width} className="attach-skeleton">
          <Skeleton width={width} height="10px" />
          <Skeleton width="120px" height="10px" />
        </div>
      ))}
    </div>
  );
}

export function AttachError({ message, onRetry }) {
  return (
    <div className="attach-note" role="alert">
      <TriangleAlert size={24} className="attach-note__icon" aria-hidden="true" />
      <p>{message}</p>
      <Button variant="secondary" onClick={onRetry}>Try again</Button>
    </div>
  );
}

export function AttachEmpty({ children }) {
  return <p className="attach-note" role="status">{children}</p>;
}
