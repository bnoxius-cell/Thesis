import { useCallback } from "react";
import { fetchMyClasses, fetchMyResults } from "@/shared/api/classes";
import useLoaded from "@/shared/hooks/useLoaded";

export const useMyClasses = () => useLoaded(fetchMyClasses);

export const useMyResults = (classId) => useLoaded(useCallback(() => fetchMyResults(classId), [classId]));
