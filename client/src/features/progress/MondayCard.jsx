import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button, Card } from "@/shared/ui";
import { toISODate } from "@/utils/scheduleUtils";
import BeforeAfter from "./BeforeAfter";
import { mondaySummary } from "./progressWords";
import useCheckInTarget from "./useCheckInTarget";
import useProgress from "./useProgress";
import "./progress.css";

const MONDAY = 1;

// The Monday on which this student last pressed Hide. Storage can throw: then Hide lasts until a reload.
const keyFor = (userId) => `stresscare:monday-card-hidden:${userId}`;

function readHidden(userId) {
  try {
    return localStorage.getItem(keyFor(userId));
  } catch {
    return null;
  }
}

function Report({ user, now, refreshKey, onHide }) {
  const { data } = useProgress("30d", refreshKey);
  const checkIn = useCheckInTarget(user, now);
  // Quiet while loading, after a failure, and when there is nothing to say.
  const summary = data && mondaySummary(data, toISODate(now));
  if (!summary) return null;

  return (
    <Card as="section" className="progress-card progress-monday" aria-labelledby="progress-monday">
      <header className="progress-card__head">
        <div className="progress-card__titles">
          <h2 id="progress-monday" className="progress-card__title progress-card__title--large">Last week, in short</h2>
          <p className="progress-card__subtitle">Compared with the week before. Shows on Mondays.</p>
        </div>
        <Button variant="ghost" onClick={onHide}>Hide</Button>
      </header>
      {summary.hasCheckins ? (
        <>
          <BeforeAfter rows={summary.rows} />
          <Link className="progress-link" to="/wellbeing/progress">
            See your progress <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </>
      ) : (
        <div className="progress-short">
          <p className="progress-short__title">Not enough to compare yet.</p>
          <p>One check-in this week shows how things are moving. Your workload is already counted.</p>
          <div className="progress-short__actions">
            <Button {...checkIn}>Check in</Button>
            <Link className="progress-link" to="/wellbeing/progress">See your progress</Link>
          </div>
        </div>
      )}
    </Card>
  );
}

function MondayOnly({ user, now, refreshKey }) {
  const today = toISODate(now);
  const [hidden, setHidden] = useState(() => readHidden(user._id));

  const hide = () => {
    setHidden(today);
    try {
      localStorage.setItem(keyFor(user._id), today);
    } catch {
      // Hidden until the page is reloaded.
    }
  };

  if (hidden === today) return null;
  return <Report user={user} now={now} refreshKey={refreshKey} onHide={hide} />;
}

// The weekly progress card on Home (Figma 42-HM-1): Mondays only, until Hide.
export default function MondayCard({ user, now, refreshKey }) {
  if (now.getDay() !== MONDAY || !user?._id) return null;
  return <MondayOnly user={user} now={now} refreshKey={refreshKey} />;
}
