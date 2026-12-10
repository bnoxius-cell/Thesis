import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Card } from "@/shared/ui";
import { toISODate } from "@/utils/scheduleUtils";
import BeforeAfter from "./BeforeAfter";
import ProgressCharts from "./ProgressCharts";
import ProgressContent from "./ProgressContent";
import RangeSwitch from "./RangeSwitch";
import { CAPTION, footnote, summaryRows } from "./progressWords";
import useProgress from "./useProgress";
import useProgressRange from "./useProgressRange";
import "./progress.css";

// "Your progress" on Wellbeing (Figma 42-PG-1, sparse states 42-PG-3). `refreshKey` loads it again after
// today's workload has been saved.
export default function ProgressSection({ user, now, refreshKey }) {
  const [range, setRange] = useProgressRange();
  const report = useProgress(range, refreshKey);
  const today = toISODate(now);

  return (
    <Card as="section" id="progress" className="progress-card" aria-labelledby="progress-title">
      <header className="progress-card__head">
        <div className="progress-card__titles">
          <h2 id="progress-title" className="progress-card__title progress-card__title--large">Your progress</h2>
          <p className="progress-card__subtitle">Is it getting lighter? Your own check-ins and workload.</p>
        </div>
        <RangeSwitch value={range} onChange={setRange} />
      </header>
      <ProgressContent report={report} user={user} now={now}>
        {(data) => (
          <>
            <BeforeAfter
              rows={summaryRows(data.compare, { range: data.range, today })}
              note={footnote(data.compare, today)}
            />
            <ProgressCharts data={data} height={96} labelledHeight={110} sharedAxis />
          </>
        )}
      </ProgressContent>
      <p className="progress-caption">{CAPTION}</p>
      <Link className="progress-link" to="/wellbeing/progress">
        See every week <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </Card>
  );
}
