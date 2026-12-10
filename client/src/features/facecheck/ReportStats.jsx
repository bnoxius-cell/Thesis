import "./report.css";

// The face check report's numbers as a row of cards (Figma 44-ST-5 and 44-TC-5): value on top, label under.
// `items` are [{ label, value }] from reportWords.js.
export default function ReportStats({ items }) {
  return (
    <ul className="face-report-stats">
      {items.map(({ label, value }) => (
        <li key={label} className="face-report-stat">
          <span className="face-report-stat__value">{value}</span>
          <span className="face-report-stat__label">{label}</span>
        </li>
      ))}
    </ul>
  );
}
