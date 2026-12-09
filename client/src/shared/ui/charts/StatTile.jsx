import "./charts.css";

// One headline number with its label above and a quiet line below (Figma Stat tile 455:79).
export default function StatTile({ label, value, hint }) {
  return (
    <div className="stat-tile">
      <p className="stat-tile__label">{label}</p>
      <p className="stat-tile__value">{value}</p>
      {hint && <p className="stat-tile__hint">{hint}</p>}
    </div>
  );
}
