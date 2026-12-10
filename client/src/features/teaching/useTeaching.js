import { useCallback, useEffect, useState } from "react";
import { fetchMembers, fetchScan, fetchScans, fetchTeaching } from "@/shared/api/classes";

// Loads one answer and keeps it editable. `load` answers { data } or { error, status } and must keep the same
// identity between renders.
//   status    "loading" | "ready" | "failed"
//   data      the API's answer; `error` and `code` (the HTTP status) when it failed
//   reload    asks again; what is on screen stays until the new answer, and survives a failed one
//   update    changes the loaded data in place after a save
function useLoaded(load) {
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

export const useClasses = () => useLoaded(fetchTeaching);

// One of the teacher's classes, out of their list (there is no single-class route). `found` is undefined
// until the list has loaded, null when they have no such class.
export function useTeachingClass(classId) {
  const classes = useClasses();
  const found = classes.data ? classes.data.classes.find((row) => row.id === classId) ?? null : undefined;
  return { ...classes, found };
}

export const useMembers = (classId) => useLoaded(useCallback(() => fetchMembers(classId), [classId]));
export const useScans = (classId) => useLoaded(useCallback(() => fetchScans(classId), [classId]));
export const useScanReport = (classId, scanId) => useLoaded(useCallback(() => fetchScan(classId, scanId), [classId, scanId]));

// When each class was last scanned: { [classId]: iso | null }, filled in as the answers arrive. The class
// list doesn't carry it, so each class's scans are asked for. `classes` must keep its identity between renders.
export function useLastScans(classes) {
  const [lastById, setLastById] = useState({});

  useEffect(() => {
    let live = true;
    (classes ?? []).forEach(({ id }) => {
      fetchScans(id).then(({ data }) => {
        if (live && data) setLastById((prev) => ({ ...prev, [id]: data.scans[0]?.createdAt ?? null }));
      });
    });
    return () => {
      live = false;
    };
  }, [classes]);

  return lastById;
}
