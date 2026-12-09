import { SURVEY_KINDS } from "@/features/checkin/surveyDue";
import CheckInCard from "./CheckInCard";
import FaceCheckCard from "./FaceCheckCard";
import useCheckInHistory from "./useCheckInHistory";

// The check-in cards side by side (stacked on phones): PSS-10, WHO-5 and, where there is a camera, the
// optional face check. `user` is the signed-in account.
export default function CheckInCards({ user, now }) {
  const history = useCheckInHistory();
  return (
    <div className="wellbeing-checkins">
      {SURVEY_KINDS.map((kind) => (
        <CheckInCard key={kind} kind={kind} user={user} history={history[kind]} now={now} />
      ))}
      <FaceCheckCard user={user} now={now} />
    </div>
  );
}
