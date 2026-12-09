import "./charts.css";

// Named totals side by side (Figma 42-CH-1): each row is a label, a bar sized against the largest row, and
// the number as text, so the bars add nothing a screen reader would miss. rows: [{ label, value }].
export default function HorizontalBars({ rows }) {
  const largest = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className="h-bars">
      {rows.map(({ label, value }) => (
        <li key={label} className="h-bars__row">
          <span className="h-bars__label">{label}</span>
          <span className="h-bars__track" aria-hidden="true">
            <span className="h-bars__fill" style={{ width: `${(value / largest) * 100}%` }} />
          </span>
          <span className="h-bars__value tabular">{value}</span>
        </li>
      ))}
    </ul>
  );
}
