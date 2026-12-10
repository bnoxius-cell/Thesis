import { monthDay } from "@/shared/lib/dates";
import { toISODate } from "@/utils/scheduleUtils";
import BeforeAfter from "./BeforeAfter";
import ProgressCharts from "./ProgressCharts";
import WeekList from "./WeekList";
import { CAPTION, CITATIONS, footnote, summaryRows } from "./progressWords";
import usePrintInLightColours from "./usePrintInLightColours";

// The printed report (Figma 463:2067), an A4 page the browser can save as a PDF. It waits off screen at its
// printed width, so the charts are already drawn at the right size when the page is printed.
export default function PrintReport({ data, name, now }) {
  usePrintInLightColours();
  const today = toISODate(now);
  const details = [name, `${monthDay(data.buckets[0].start)} to ${monthDay(today)}`, `Printed ${monthDay(today)}`];

  return (
    <div className="progress-print" aria-hidden="true">
      <header className="progress-print__head">
        <p className="progress-print__brand">StressCare</p>
        <p className="progress-print__title">Progress report</p>
        <p className="progress-print__details">{details.filter(Boolean).join("  ·  ")}</p>
      </header>
      <BeforeAfter rows={summaryRows(data.compare, { range: data.range, today })} note={footnote(data.compare, today)} />
      <ProgressCharts data={data} height={96} labelledHeight={110} sharedAxis />
      <WeekList buckets={data.buckets} unit={data.unit} />
      <p className="progress-caption">{`${CAPTION} ${CITATIONS}`}</p>
    </div>
  );
}
