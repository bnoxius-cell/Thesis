import { useEffect, useState } from "react";

const NOTHING = { range: null, data: null, failed: false };

// Loads a report for a range and loads it again when the range (or `refreshKey`) changes. `fetcher(range)`
// answers { data } or { error } and must keep the same identity between renders.
//   status   "loading" (nothing to show yet) | "refreshing" (the other range stays on screen until this one
//            arrives, so the page keeps its size) | "ready" | "failed"
//   data     the API's answer
//   reload   tries again after a failure
export default function useRangeData(fetcher, range, refreshKey) {
  const [result, setResult] = useState(NOTHING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    fetcher(range).then(({ data }) => {
      if (live) setResult((previous) => (data ? { range, data, failed: false } : { ...previous, range, failed: true }));
    });
    return () => {
      live = false;
    };
  }, [fetcher, range, attempt, refreshKey]);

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
