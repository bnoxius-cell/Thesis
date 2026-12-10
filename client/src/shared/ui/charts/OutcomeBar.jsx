import ChartLegend from "./ChartLegend";
import "./charts.css";

// Parts of one whole with n (Figma 42-CH-1 outcome bar 458:182): a heading, "n = 34", one bar split into
// parts sized by their counts with a 2px gap, and the counts in words under it. parts: [{ label, value,
// tone }] with tone good | same | watch (never red). With `parts` null (too few people) the bar is a dashed
// empty track and `hiddenText` says why.
export default function OutcomeBar({ title, n, parts, hiddenText }) {
  const shown = parts?.filter(({ value }) => value > 0);
  return (
    <div className="outcome">
      <div className="outcome__head">
        <h3 className="outcome__title">{title}</h3>
        <span className="outcome__n tabular">n = {n}</span>
      </div>
      {parts ? (
        <>
          <div className="outcome__bar" role="img" aria-label={`${title}: ${parts.map(({ label }) => label).join(", ")}, of ${n} people`}>
            {shown.map(({ label, value, tone }) => (
              <span key={label} className={`outcome__part outcome__part--${tone}`} style={{ flexGrow: value }} />
            ))}
          </div>
          <ChartLegend items={parts.map(({ label, tone }) => ({ label, mark: "bar", tone }))} />
        </>
      ) : (
        <>
          <div className="outcome__bar outcome__bar--empty" aria-hidden="true" />
          <p className="outcome__hidden">{hiddenText}</p>
        </>
      )}
    </div>
  );
}
