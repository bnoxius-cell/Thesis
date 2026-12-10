import { useCallback, useEffect, useState } from "react";

// Loads one answer and keeps it editable. `load` answers { data } or { error, status } and must keep the same
// identity between renders.
//   status    "loading" | "ready" | "failed"
//   data      the API's answer; `error` and `code` (the HTTP status) when it failed
//   reload    asks again; what is on screen stays until the new answer, and survives a failed one
//   update    changes the loaded data in place after a save
export default function useLoaded(load) {
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    load().then(({ data, error, status }) => {
      if (!live) return;
      if (data) setState({ status: "ready", data });
      else setState((prev) => (prev.status === "ready" ? prev : { status: "failed", error, code: status }));
    });
    return () => {
      live = false;
    };
  }, [load, attempt]);

  const reload = useCallback(() => {
    setState((prev) => (prev.status === "ready" ? prev : { status: "loading" }));
    setAttempt((n) => n + 1);
  }, []);
  const update = useCallback((change) => {
    setState((prev) => (prev.status === "ready" ? { ...prev, data: change(prev.data) } : prev));
  }, []);

  return { ...state, reload, update };
}
