import "./charts.css";

// A grid of shaded cells (Figma 42-CH-1 heatmap 458:206): rows down the side, columns across the top, five
// steps of the accent. It is a real table, so each cell's words (`text`) are read out with its row and
// column, and show on hover. rows: [{ label, cells: [{ level, text }] }] with level 0 to 4, or null for a
// hidden cell (drawn dashed).
export default function Heatmap({ label, columns, rows }) {
  return (
    <table className="heatmap">
      <caption className="sr-only">{label}</caption>
      <thead>
        <tr>
          <td className="heatmap__corner" />
          {columns.map((column) => <th key={column} scope="col" className="heatmap__col">{column}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={row.label} style={{ "--row": i }}>
            <th scope="row" className="heatmap__row">{row.label}</th>
            {row.cells.map(({ level, text }, j) => (
              <td key={columns[j]} className="heatmap__slot">
                <span className={`heatmap__cell heatmap__cell--${level ?? "hidden"}`} title={text} aria-hidden="true" />
                <span className="sr-only">{text}</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
