import { useLocation } from "react-router-dom";
import { Button, Card, Chip } from "@/shared/ui";
import RetakeNotice from "@/features/checkin/RetakeNotice";
import { QUESTIONNAIRES } from "@/features/checkin/questionnaires";
import { SURVEY_KINDS, daysLabel, surveyDue } from "@/features/checkin/surveyDue";

function CheckInRow({ status }) {
  const { icon: Icon, name, topic, validDays } = QUESTIONNAIRES[status.kind];
  return (
    <li className="home-checkins__row">
      <span className="home-checkins__icon" aria-hidden="true"><Icon size={18} /></span>
      <div className="home-checkins__text">
        <span className="home-row__title">{name}, {topic}</span>
        <span className="home-checkins__every">Every {validDays} days</span>
      </div>
      {status.due
        ? <Chip tone="watch">Due now</Chip>
        : <span className="home-checkins__when">Due in {daysLabel(status.dueInDays)}</span>}
    </li>
  );
}

// Check-ins (Figma 470:2369 to 470:2488): the one quiet place that says what is due. With nothing due it
// shows either the retake wait (a check-in taken in the last few days) or a line saying there is nothing
// to do.
export default function CheckInsCard({ user, now }) {
  const { pathname, search, hash } = useLocation();
  const statuses = SURVEY_KINDS.map((kind) => surveyDue(kind, user, now));
  const due = statuses.find((status) => status.due);
  // With two waiting, name the one that opens again first.
  const waiting = statuses.filter((status) => status.blocked).sort((a, b) => a.retakeInDays - b.retakeInDays)[0];

  return (
    <Card as="section" className="home-checkins" aria-labelledby="home-checkins">
      <h2 id="home-checkins" className="home-card__title">Check-ins</h2>
      <ul className="home-checkins__rows">
        {statuses.map((status) => <CheckInRow key={status.kind} status={status} />)}
      </ul>
      {due && (
        <Button to={`/wellbeing/check-in/${due.kind}`} state={{ from: pathname + search + hash }}>Check in</Button>
      )}
      {!due && waiting && (
        <>
          <RetakeNotice status={waiting} user={user} now={now} />
          <Button variant="secondary" disabled>Check in again in {daysLabel(waiting.retakeInDays)}</Button>
        </>
      )}
      {!due && !waiting && (
        <p className="home-checkins__quiet">
          Nothing to do today. We will remind you quietly here, not by notification.
        </p>
      )}
    </Card>
  );
}
