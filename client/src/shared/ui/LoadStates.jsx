import { CircleAlert } from "lucide-react";
import Button from "./Button";
import Skeleton from "./Skeleton";
import "./load-states.css";

// What a page of stacked cards shows while it loads.
export function CardsSkeleton() {
  return (
    <div className="load-skeleton" role="status" aria-label="Loading">
      <Skeleton className="load-skeleton__card" height="116px" />
      <Skeleton className="load-skeleton__card" height="240px" />
    </div>
  );
}

// Shown instead of content that couldn't load: the server's plain message and a retry.
export function LoadError({ message, onRetry }) {
  return (
    <div className="load-error" role="alert">
      <CircleAlert size={20} aria-hidden="true" />
      <p>{message}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>
    </div>
  );
}
