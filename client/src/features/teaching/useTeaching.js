import { useCallback, useEffect, useState } from "react";
import {
  fetchMembers, fetchReceivedReport, fetchReceivedReports, fetchScan, fetchScans, fetchTeaching,
} from "@/shared/api/classes";
import useLoaded from "@/shared/hooks/useLoaded";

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
export const useReceivedReports = () => useLoaded(fetchReceivedReports);
export const useReceivedReport = (reportId) => useLoaded(useCallback(() => fetchReceivedReport(reportId), [reportId]));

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
