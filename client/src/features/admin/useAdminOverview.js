import useRangeData from "@/shared/hooks/useRangeData";
import { fetchAdminOverview } from "@/shared/api/admin";

// The admin overview for a range ("12w" | "26w"). See useRangeData for the statuses.
export default function useAdminOverview(range) {
  return useRangeData(fetchAdminOverview, range);
}
