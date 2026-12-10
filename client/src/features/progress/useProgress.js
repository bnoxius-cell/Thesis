import useRangeData from "@/shared/hooks/useRangeData";
import { fetchProgress } from "@/shared/api/progress";

// The student's progress for a range. See useRangeData for the statuses.
export default function useProgress(range, refreshKey) {
  return useRangeData(fetchProgress, range, refreshKey);
}
