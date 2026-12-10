import { Clock } from "lucide-react";
import { daysAgoText } from "@/shared/lib/dates";
import { CHECKIN_RETAKE_DAYS } from "@/utils/workload";
import { QUESTIONNAIRES } from "./questionnaires";
import { daysLabel } from "./surveyDue";
import "./retake.css";

// Why a check-in can't be taken again yet (Figma 470:2431). `status` is a blocked surveyDue answer and
// `titleAs` makes the title the page's heading where the notice is the whole screen.
export default function RetakeNotice({ status, user, now, titleAs: Title = "p" }) {
  const { name, lastField } = QUESTIONNAIRES[status.kind];
  return (
    <div className="checkin-retake">
      <Clock size={18} aria-hidden="true" />
      <div>
        <Title className="checkin-retake__title">You checked in recently</Title>
        <p className="checkin-retake__text">
          You did a {name} check-in {daysAgoText(user[lastField], now).toLowerCase()}. You can't retake it within{" "}
          {CHECKIN_RETAKE_DAYS} days, so you can check in again in {daysLabel(status.retakeInDays)}.
        </p>
      </div>
    </div>
  );
}
