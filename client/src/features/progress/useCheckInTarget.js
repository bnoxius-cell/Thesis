import { useLocation } from "react-router-dom";
import { nextDueSurvey } from "@/features/checkin/surveyDue";

// Where a "Check in" button goes: the check-in that is due, or the cards on Wellbeing when none is. Spread
// the answer onto a Button or Link.
export default function useCheckInTarget(user, now) {
  const { pathname, search, hash } = useLocation();
  const due = nextDueSurvey(user, () => null, now);
  return due
    ? { to: `/wellbeing/check-in/${due.kind}`, state: { from: pathname + search + hash } }
    : { to: "/wellbeing#feeling" };
}
