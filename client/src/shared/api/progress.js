import { get, put } from "./http";

// Today's workload as worked out in the app (whole numbers 0 to 100). One row a day: a later send replaces it.
export const saveWorkload = (score, loadScore) => put("/api/progress/workload", { score, loadScore });

// The signed-in student's own progress. `range` is "7d", "30d" or "all". Answers { data } with
// { range, unit, buckets, compare, firstDataAt, rules }, or { error }.
export const fetchProgress = (range) => get(`/api/progress?range=${encodeURIComponent(range)}`);
