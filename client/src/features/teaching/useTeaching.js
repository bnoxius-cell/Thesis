import { useCallback } from "react";
import {
  fetchMembers, fetchMood, fetchMoods, fetchReceivedReport, fetchReceivedReports, fetchScan, fetchScans, fetchSession,
  fetchSessions, fetchTeaching,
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
export const useMoods = (classId) => useLoaded(useCallback(() => fetchMoods(classId), [classId]));
export const useMood = (classId, moodId) => useLoaded(useCallback(() => fetchMood(classId, moodId), [classId, moodId]));
export const useSessions = (classId) => useLoaded(useCallback(() => fetchSessions(classId), [classId]));
export const useSession = (classId, sessionId) => useLoaded(useCallback(() => fetchSession(classId, sessionId), [classId, sessionId]));
export const useReceivedReports = () => useLoaded(fetchReceivedReports);
export const useReceivedReport = (reportId) => useLoaded(useCallback(() => fetchReceivedReport(reportId), [reportId]));
