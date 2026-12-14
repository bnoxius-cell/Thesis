import { readableCount } from "../engine/moodBands";
import { MoodBar } from "../MoodTotals";
import { liveCounts, liveVerdict } from "./sessionCopy";
import "../teaching.css";

// One photo's totals: the headline, the bar and each count in words. `live` reads a new headline out.
export default function PhotoCounts({ counts, live = false }) {
  const verdict = liveVerdict(counts);
  return (
    <>
      <p className="teach-live__verdict" aria-live={live ? "polite" : undefined}>
        <span aria-hidden="true">{verdict.emoji}</span> {verdict.text}
      </p>
      {readableCount(counts) > 0 && <MoodBar counts={{ ...counts, unsure: 0 }} />}
      <ul className="teach-live__counts">
        {liveCounts(counts).map(({ key, emoji, text }) => (
          <li key={key}><span aria-hidden="true">{emoji}</span> {text}</li>
        ))}
      </ul>
    </>
  );
}
