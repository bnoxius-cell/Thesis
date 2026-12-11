import { BANDS } from "@/shared/lib/classScanWords";
import {
  BAND_NAMES, facesFoundLine, facesText, moodAdvice, moodLine, MOOD_DISCLAIMER, unreadLine, verdictHeading,
} from "./copy";
import { moodShares, readableCount } from "./engine/moodBands";
import "./teaching.css";

// The bands as shares of one bar. Decorative: the counts are always written out next to it.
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

// One reading in full (45-MD-4 and 45-MD-6): the verdict, each band's share and bar, what to do, and
// the faces left out. Percentages need at least two readable faces. Totals only, never a person.
export default function MoodTotals({ counts }) {
  const heading = verdictHeading(counts);
  if (!heading) return null;
  const several = readableCount(counts) > 1;
  const unread = unreadLine(counts);
  return (
    <>
      <div className="teach-verdict">
        <p className="teach-verdict__eyebrow">Overall</p>
        <h2 className="teach-verdict__title">{heading}</h2>
        <p className="teach-verdict__faces">{facesFoundLine(counts)}</p>
      </div>
      {several && (
        <>
          <ul className="teach-shares">
            {moodShares(counts).map(({ band, count, percent }) => (
              <li key={band} data-band={band}>
                <span className="teach-shares__percent">{percent}%</span>
                <span className="teach-shares__label">{BAND_NAMES[band]}</span>
                <span className="teach-shares__count">{facesText(count)}</span>
              </li>
            ))}
          </ul>
          <MoodBar counts={{ ...counts, unsure: 0 }} />
        </>
      )}
      <div className="teach-advice">
        <p className="teach-advice__title">What you could do</p>
        <p className="teach-advice__line">{moodAdvice(counts)}</p>
      </div>
      {unread && <p className="teach-unread">{unread}</p>}
      <p className="teach-disclaimer">{MOOD_DISCLAIMER}</p>
    </>
  );
}
