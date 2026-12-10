import { useId } from "react";
import { Card, Chip, LoadError } from "@/shared/ui";
import { bandOf, scanTitle } from "@/shared/lib/classScanWords";
import { RESULTS_NOTE, resultMeta } from "./copy";

// The student's own rows from each scan of one class. Never the photo: it shows other students too.
export default function ResultsCard({ results }) {
  const id = useId();
  const rows = results.data?.results;
  return (
    <Card as="section" className="classroom-card classroom-card--list" aria-labelledby={id}>
      <h2 id={id} className="classroom-title">Your results</h2>
      {results.status === "loading" && <p className="classroom-text" role="status">Loading...</p>}
      {results.status === "failed" && <LoadError message={results.error} onRetry={results.reload} />}
      {rows?.length === 0 && <p className="classroom-text">No results yet.</p>}
      {rows?.length > 0 && (
        <ul className="classroom-list">
          {rows.map((result) => (
            <li key={result.scanId} className="classroom-item">
              <div className="classroom-item__main">
                <p className="classroom-item__title">{scanTitle(result)}</p>
                <p className="classroom-meta">{resultMeta(result)}</p>
              </div>
              <Chip tone={bandOf(result.band).tone}>{bandOf(result.band).label}</Chip>
            </li>
          ))}
        </ul>
      )}
      <p className="classroom-meta">{RESULTS_NOTE}</p>
    </Card>
  );
}
