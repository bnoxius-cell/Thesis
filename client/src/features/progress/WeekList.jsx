import { Chip } from "@/shared/ui";
import { weekRows } from "./progressWords";

// One line per day, week or month, newest first (Figma 42-PG-2).
export default function WeekList({ buckets, unit }) {
  return (
    <div className="progress-weeks">
      <ul className="progress-weeks__list">
        {weekRows(buckets, unit).map((week) => (
          <li key={week.key} className="progress-week">
            <p className="progress-week__title">{week.title}</p>
            <div className="progress-week__band">
              {week.band && <Chip tone={week.band.tone}>{week.band.label}</Chip>}
            </div>
            <p className="progress-week__details">
              <span className="progress-week__checkins">{week.checkins}</span>
              <span className="progress-week__tasks">{week.tasks}</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
