import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Button, Card } from "@/shared/ui";
import Page from "@/app/shell/Page";
import { useAuth } from "@/pages/authentication/AuthContext";
import useNow from "@/shared/hooks/useNow";
import { toISODate } from "@/utils/scheduleUtils";
import BeforeAfter from "./BeforeAfter";
import PrintReport from "./PrintReport";
import ProgressCharts from "./ProgressCharts";
import ProgressContent from "./ProgressContent";
import RangeSwitch from "./RangeSwitch";
import WeekList from "./WeekList";
import { CAPTION, footnote, hasNoData, summaryRows, unitNoun } from "./progressWords";
import useProgress from "./useProgress";
import useProgressRange from "./useProgressRange";
import "./progress.css";

const capitalised = (word) => word.charAt(0).toUpperCase() + word.slice(1);

// The Progress page (Figma 42-PG-2, /wellbeing/progress): then and now, bigger charts, one line per week
// and a printable report.
export default function ProgressPage() {
  const { userData } = useAuth();
  const now = useNow();
  const [range, setRange] = useProgressRange();
  const report = useProgress(range);
  const today = toISODate(now);
  const printable = (report.status === "ready" || report.status === "refreshing") && !hasNoData(report.data);

  // "See every week" sits far down Wellbeing; this page starts at its top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <Page title="Progress">
      <div className="progress-page">
        <div className="progress-toolbar">
          <nav className="progress-crumbs" aria-label="Breadcrumb">
            <Link to="/wellbeing">Wellbeing</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Progress</span>
          </nav>
          <RangeSwitch value={range} onChange={setRange} />
          <Button variant="secondary" disabled={!printable} onClick={() => window.print()}>Print report</Button>
        </div>

        <ProgressContent report={report} user={userData} now={now}>
          {(data) => {
            const unit = unitNoun(data.unit);
            return (
              <>
                <BeforeAfter
                  rows={summaryRows(data.compare, { range: data.range, today })}
                  note={footnote(data.compare, today)}
                />
                <Card as="section" className="progress-card" aria-labelledby="progress-over-time">
                  <header className="progress-card__titles">
                    <h2 id="progress-over-time" className="progress-card__title">Over time</h2>
                    <p className="progress-card__subtitle">
                      {capitalised(unit)}s, newest on the right. A dot marks a {unit} with a reading.
                    </p>
                  </header>
                  <ProgressCharts data={data} height={150} />
                </Card>
                <Card as="section" className="progress-card" aria-labelledby="progress-every">
                  <header className="progress-card__titles">
                    <h2 id="progress-every" className="progress-card__title">Every {unit}</h2>
                    <p className="progress-card__subtitle">Load, check-ins and tasks done, one line per {unit}.</p>
                  </header>
                  <WeekList buckets={data.buckets} unit={data.unit} />
                </Card>
              </>
            );
          }}
        </ProgressContent>
        <p className="progress-caption">{CAPTION}</p>
      </div>
      {printable && <PrintReport data={report.data} name={userData?.name} now={now} />}
    </Page>
  );
}
