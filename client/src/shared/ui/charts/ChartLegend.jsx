import "./charts.css";

// What each mark means, in words, under a chart. items: [{ label, mark }] where mark is one of
// bar | bar-so-far | circle | square | gap | hidden (the same marks the charts draw), and tone is accent,
// accent-low (the lightest heatmap step), good, same or watch.
export default function ChartLegend({ items }) {
  return (
    <ul className="chart-legend">
      {items.map(({ label, mark, tone = "accent" }) => (
        <li key={label} className="chart-legend__item">
          <span className={`chart-legend__mark chart-legend__mark--${mark} chart-legend__mark--${tone}`} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}
