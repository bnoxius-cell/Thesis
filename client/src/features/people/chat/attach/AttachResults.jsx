import { TriangleAlert } from "lucide-react";
import { Button, Skeleton } from "@/shared/ui";
import { SHARE_KINDS } from "@/features/share";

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

// Items to pick from. `withIcon` marks each row's kind when the rows come from different ones.
export function AttachItems({ entries, withIcon = false, onPick }) {
  return entries.map((entry) => {
    const Icon = SHARE_KINDS[entry.kind].icon;
    return (
      <button key={entry.key} type="button" className="attach-row attach-row--item" onClick={() => onPick(entry)}>
        {withIcon && <Icon size={20} className="attach-row__icon" aria-hidden="true" />}
        <span className="attach-text">
          <span className="attach-text__title">{entry.label}</span>
          {entry.sub && <span className="attach-text__detail">{entry.sub}</span>}
        </span>
      </button>
    );
  });
}
