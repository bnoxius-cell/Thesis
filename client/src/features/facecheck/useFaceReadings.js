import { useCallback, useEffect, useState } from "react";
import { fetchFaceReadings } from "@/shared/api/face";

const LOADING = Object.freeze({ status: "loading", readings: [] });
const IDLE = Object.freeze({ status: "idle", readings: [] });

// The student's latest face readings, newest first, as { status, readings, reload }. status is
// "idle" (not asked: `enabled` is false), "loading", "ready" or "failed". Readings are numbers and a
// date only (see the server's toPublic).
export default function useFaceReadings({ limit = 5, enabled = true } = {}) {
  const [state, setState] = useState(LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    fetchFaceReadings(limit).then(({ data }) => {
      if (live) setState(data ? { status: "ready", readings: data.readings } : { status: "failed", readings: [] });
    });
    return () => {
      live = false;
    };
  }, [enabled, limit, attempt]);

  const reload = useCallback(() => {
    setState(LOADING);
    setAttempt((count) => count + 1);
  }, []);

  return { ...(enabled ? state : IDLE), reload };
}
