import { BANDS } from "@/shared/lib/classScanWords";
import { moodLine, MOOD_DISCLAIMER } from "./copy";
import { moodSummary } from "./engine/moodBands";
import "./teaching.css";

// The four bands as shares of one bar. Decorative: the counts are always written out next to it.
export function MoodBar({ counts }) {
  return (
    <div className="teach-bar" aria-hidden="true">
      {BANDS.map(({ key }) => counts[key] > 0 && <span key={key} data-band={key} style={{ flexGrow: counts[key] }} />)}
    </div>
  );
}

// A row of the class page's list: the bar and the counts in words.
export function MoodSummary({ counts }) {
  return (
    <>
      <MoodBar counts={counts} />
      <p className="classroom-meta teach-mood__line">{moodLine(counts)}</p>
    </>
  );
}

// One reading in full (45-MD-4 and 45-MD-6): faces read, the bar, each band's count and what it means.
export default function MoodTotals({ counts }) {
  const faces = BANDS.reduce((sum, { key }) => sum + counts[key], 0);
  return (
    <>
      <p className="classroom-item__title">{moodSummary(counts)}</p>
      <p className="classroom-meta">{faces === 1 ? "1 face" : `${faces} faces`} found</p>
      <MoodBar counts={counts} />
      <ul className="teach-totals">
        {BANDS.map(({ key, label }) => (
          <li key={key} data-band={key}>
            <span className="teach-totals__label">{label}</span>
            <span className="teach-totals__count">{counts[key]}</span>
          </li>
        ))}
      </ul>
      <p className="teach-disclaimer">{MOOD_DISCLAIMER}</p>
    </>
  );
}
