import { useCallback, useEffect } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/shared/ui";
import NotFound from "@/app/NotFound";
import usePageTitle from "@/app/usePageTitle";
import useNow from "@/shared/hooks/useNow";
import { useAuth } from "@/pages/authentication/AuthContext";
import CheckInGate from "./CheckInGate";
import CheckInQuestion from "./CheckInQuestion";
import CheckInResult from "./CheckInResult";
import RetakeNotice from "./RetakeNotice";
import { isCheckInKind, QUESTIONNAIRES } from "./questionnaires";
import { daysLabel, surveyDue } from "./surveyDue";
import useCheckIn from "./useCheckIn";
import "./checkin.css";

function CheckInFlow({ questionnaire }) {
  const navigate = useNavigate();
  const from = useLocation().state?.from;
  const flow = useCheckIn(questionnaire.kind);
  const { step, answers, saving, error, score, savedId } = flow;
  const saved = score !== null;
  const { userData } = useAuth();
  const now = useNow();
  const timing = surveyDue(questionnaire.kind, userData, now);
  // Said before the first question, so nobody answers them all only to be refused.
  const blocked = !saved && !saving && timing.blocked;
  usePageTitle(`${questionnaire.name} check-in`);

  // Back to the page the student came from, or Wellbeing when they opened the link directly.
  const exit = useCallback(() => {
    navigate(typeof from === "string" && from.startsWith("/") ? from : "/wellbeing", { replace: true });
  }, [navigate, from]);

  // Esc leaves, as Exit does, except while the answers are going up.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape" && !saving) exit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving, exit]);

  return (
    <div className="checkin">
      <header className="checkin-top">
        <Button variant="ghost" disabled={saving} onClick={exit}>Exit</Button>
        <span className="checkin-top__label">{questionnaire.name} check-in</span>
      </header>
      <div className="checkin-main">
        {saved && <CheckInResult questionnaire={questionnaire} score={score} savedId={savedId} />}
        {blocked && (
          <div className="checkin-column checkin-column--enter">
            <RetakeNotice status={timing} user={userData} now={now} titleAs="h1" />
            <div className="checkin-actions">
              <Button variant="secondary" disabled>Check in again in {daysLabel(timing.retakeInDays)}</Button>
              <Button variant="ghost" onClick={exit}>Go back</Button>
            </div>
          </div>
        )}
        {!saved && !blocked && step === -1 && (
          <CheckInGate
            questionnaire={questionnaire}
            ticks={flow.ticks}
            onTick={flow.tick}
            acknowledged={flow.acknowledged}
            notice={flow.gateNotice}
            onStart={flow.start}
            onExit={exit}
          />
        )}
        {!saved && !blocked && step >= 0 && (
          <CheckInQuestion
            questionnaire={questionnaire}
            step={step}
            count={flow.count}
            picked={answers[step]}
            saving={saving}
            error={error}
            onPick={flow.choose}
            onNext={flow.next}
            onBack={flow.back}
          />
        )}
      </div>
    </div>
  );
}

// The check-in screen: /wellbeing/check-in/pss or /who. Anything else is a page that doesn't exist.
export default function CheckInPage() {
  const { kind } = useParams();
  if (!isCheckInKind(kind)) return <NotFound />;
  return <CheckInFlow key={kind} questionnaire={QUESTIONNAIRES[kind]} />;
}
