import { useEffect, useState } from "react";
import { fetchAdminOverview } from "@/shared/api/admin";

const NOTHING = { range: null, data: null, failed: false };

// Loads the admin overview for a range ("12w" | "26w") and loads it again when the range changes.
//   status   "loading" (nothing to show yet) | "refreshing" (the other range stays on screen until this one
//            arrives, so the page keeps its size) | "ready" | "failed"
//   data     the API's overview
//   reload   tries again after a failure
export default function useAdminOverview(range) {
  const [result, setResult] = useState(NOTHING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    fetchAdminOverview(range).then(({ data }) => {
      if (live) setResult((previous) => (data ? { range, data, failed: false } : { ...previous, range, failed: true }));
    });
    return () => {
      live = false;
    };
  }, [range, attempt]);

  const reload = () => {
    setResult(NOTHING);
    setAttempt((n) => n + 1);
  };

  const current = result.range === range;
  let status = "loading";
  if (current && result.failed) status = "failed";
  else if (current) status = "ready";
  else if (result.data) status = "refreshing";
  return { status, data: result.data, reload };
}
