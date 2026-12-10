import { Chip } from "@/shared/ui";
import "./progress.css";

// The "Then and now" box (Figma 42-PG-1, 42-HM-1): one line per measure, then what the lines rest on.
// `rows` come from progressWords. Three columns where there is room; stacked on a phone or a narrow card.
export default function BeforeAfter({ rows, note }) {
  return (
    <div className="progress-summary">
      <h3 className="progress-summary__title">Then and now</h3>
      <ul className="progress-summary__rows">
        {rows.map((row) => (
          <li key={row.key} className="progress-row">
            <div className="progress-row__label">
              <p className="progress-row__name">{row.name}</p>
              {row.hint && <p className="progress-row__hint">{row.hint}</p>}
            </div>
            <div className="progress-row__reading">
              <p className="progress-row__value">{row.value}</p>
              {row.note && <p className="progress-row__note">{row.note}</p>}
            </div>
            <div className="progress-row__verdict">
              {row.chip && <Chip tone={row.chip.tone}>{row.chip.label}</Chip>}
              {row.status && <span className="progress-row__status">{row.status}</span>}
            </div>
          </li>
        ))}
      </ul>
      {note && <p className="progress-summary__note">{note}</p>}
    </div>
  );
}
