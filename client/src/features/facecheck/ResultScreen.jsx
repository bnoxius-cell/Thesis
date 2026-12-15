import { useCallback, useEffect, useRef, useState } from "react";
import { Info, ScanFace } from "lucide-react";
import { Button, Card, Chip, Skeleton } from "@/shared/ui";
import { plural } from "@/shared/lib/plural";
import { deleteFaceReading, saveFaceReading } from "@/shared/api/face";
import { QUESTIONNAIRES } from "@/features/checkin/questionnaires";
import { resultWords } from "@/features/checkin/resultWords";
import { ACCURACY_NOTE, NEVER_CHANGES } from "./copy";
import { compareToUsual, compareWithBaseline, READINGS_FOR_USUAL } from "./engine/faceSignal";
import { COMPARISON_WORDS, SCALE_STEPS } from "./readingWords";
import ScreenHeading from "./ScreenHeading";
import { disagreesWithSurvey } from "./surveyAgreement";
import useFaceReadings from "./useFaceReadings";

// How many earlier readings the "usual" is built from.
const USUAL_FROM = 5;
// Saving answers 429 past the daily limit and 403 when the face check was turned off elsewhere. Trying
// again won't help, so the screen says the reading wasn't saved and offers only the way out.
const NOT_SAVED = "This reading was not saved.";
const WONT_SAVE = [403, 429];
const SAVING = Object.freeze({ status: "saving" });

// The three-step scale, with this reading's step marked.
function Scale({ kind }) {
  return (
    <ul className="fc-scale" aria-label="Where this reading sits">
      {SCALE_STEPS.map((step) => (
        <li key={step} className="fc-scale__step" aria-current={step === kind ? "true" : undefined}>
          {COMPARISON_WORDS[step].pill}
        </li>
      ))}
    </ul>
  );
}

// The face estimate in the card: the one line, then what it was compared with.
function Estimate({ earlier, comparison }) {
  if (earlier.status === "loading") {
    return (
      <div role="status" aria-label="Comparing with your usual">
        <Skeleton height="26px" />
      </div>
    );
  }
  if (!comparison) {
    return (
      <>
        <p className="fc-estimate__headline">No comparison this time</p>
        <p className="fc-estimate__note">We couldn't load your earlier readings, so there was nothing to compare with.</p>
      </>
    );
  }
  if (comparison.kind === "learning") {
    const count = READINGS_FOR_USUAL - comparison.needed + 1;
    return (
      <>
        <p className="fc-estimate__headline">{count === 1 ? "First reading, no comparison yet" : COMPARISON_WORDS.learning.headline}</p>
        <p className="fc-estimate__note">
          We need {READINGS_FOR_USUAL} face checks to learn your usual. This was reading {count} of {READINGS_FOR_USUAL}. Nothing to compare yet.
        </p>
      </>
    );
  }
  return (
    <>
      <p className="fc-estimate__headline">{COMPARISON_WORDS[comparison.kind].headline}</p>
      <Scale kind={comparison.kind} />
      <p className="fc-estimate__note">
        Compared with your usual: built from your last {plural(earlier.readings.length, "face check")}.
      </p>
    </>
  );
}

// The result (Figma 469:2388, 469:2442, 469:2488): what the face looked like against the student's own
// usual, next to the questionnaire it followed when there was one. The reading is saved as soon as the
// result shows, so leaving any way keeps it; Delete this reading removes it from the server again.
//   reading   useFaceCheck's reading
//   checkIn   null, or { kind, id, score } when it followed a check-in (score may be missing)
export default function ResultScreen({ reading, checkIn, onLeave, profile, onDiscard }) {
  if (profile) {
    const first = profile.readings[0] !== reading ? profile.readings[0] : null;
    const comparison = first && compareWithBaseline(reading, first.tension);
    return (
      <ResultView
        onLeave={onLeave}
        remove={onDiscard}
        estimate={
          <>
            <p className="fc-estimate__headline">{reading.tension}/100</p>
            {comparison && <Scale kind={comparison.kind} />}
            {first && <p className="fc-estimate__note">Compared with your first face check ({first.tension}/100).</p>}
          </>
        }
      />
    );
  }
  return <SavedResult reading={reading} checkIn={checkIn} onLeave={onLeave} />;
}

function SavedResult({ reading, checkIn, onLeave }) {
  const earlier = useFaceReadings({ limit: USUAL_FROM });
  // { status: "saving" }, { status: "saved", id } or { status: "failed", error, refused }.
  const [saved, setSaved] = useState(SAVING);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const saveStarted = useRef(false);

  const comparison = earlier.status === "ready" ? compareToUsual(reading, earlier.readings) : null;
  const questionnaire = checkIn ? QUESTIONNAIRES[checkIn.kind] : null;
  const hasScore = Boolean(questionnaire) && Number.isFinite(checkIn.score);
  const differs = hasScore && comparison && disagreesWithSurvey(checkIn.kind, checkIn.score, comparison.kind);
  const title = comparison ? COMPARISON_WORDS[comparison.kind].title : "Your face check is done";

  const checkInKind = checkIn?.kind;
  const checkInId = checkIn?.id;
  const save = useCallback(async () => {
    const link = checkInKind ? { kind: checkInKind, id: checkInId } : null;
    const { data, error: failure, status } = await saveFaceReading(reading, link);
    setSaved(data
      ? { status: "saved", id: data.id }
      : { status: "failed", error: `${failure} ${NOT_SAVED}`, refused: WONT_SAVE.includes(status) });
  }, [reading, checkInKind, checkInId]);

  // Saved once the earlier readings are in, so the comparison never includes this reading itself. The ref
  // keeps it to one save across rerenders and strict mode's second effect run.
  const earlierSettled = earlier.status !== "loading";
  useEffect(() => {
    if (!earlierSettled || saveStarted.current) return;
    saveStarted.current = true;
    save();
  }, [earlierSettled, save]);

  const retry = () => {
    setSaved(SAVING);
    save();
  };

  const remove = async () => {
    setDeleting(true);
    setDeleteError("");
    const { error: failure } = await deleteFaceReading(saved.id);
    if (failure) {
      setDeleting(false);
      setDeleteError(failure);
      return;
    }
    onLeave();
  };

  const saving = saved.status === "saving";
  const failed = saved.status === "failed";
  const error = failed ? saved.error : deleteError;

  return (
    <ResultView
      title={title} onLeave={onLeave} remove={remove}
      checkIn={checkIn} questionnaire={questionnaire} hasScore={hasScore} differs={differs}
      saving={saving} deleting={deleting} failed={failed} error={error} retry={retry} saved={saved}
      estimate={<Estimate earlier={earlier} comparison={comparison} />}
    />
  );
}

function ResultView({
  title = "Your face check is done", onLeave, remove, estimate,
  checkIn, questionnaire, hasScore, differs, saving, deleting, failed, error, retry, saved,
}) {
  return (
    <>
      <ScreenHeading icon={ScanFace} eyebrow="Face check result" title={title} />
      <Card className="checkin-card fc-side">
        {hasScore && (
          <>
            <div className="fc-side__part">
              <p className="fc-side__label">Your answers ({questionnaire.name})</p>
              <p className="fc-side__row">
                <span className="fc-side__headline">{resultWords(checkIn.kind, checkIn.score)}, {checkIn.score} of {questionnaire.max}</span>
                <Chip tone="neutral">Your score</Chip>
              </p>
              <p className="fc-estimate__note">The validated questionnaire. This is what your plan uses.</p>
            </div>
            <hr className="fc-side__divider" />
          </>
        )}
        <div className="fc-side__part">
          <p className="fc-side__label">Estimate of how tense your face looked</p>
          {estimate}
        </div>
      </Card>
      {differs && (
        <div className="fc-differ" role="note">
          <Info size={20} aria-hidden="true" />
          <div>
            <p className="fc-differ__title">These two don't match, and that's okay</p>
            <p className="fc-differ__body">
              Your answers describe a whole stretch of time. The face check only saw these few seconds, in this light, on this camera. Go with how you actually feel.
            </p>
          </div>
        </div>
      )}
      <div className="checkin-notes">
        <p>It is an estimate, not a diagnosis. {ACCURACY_NOTE} {NEVER_CHANGES}</p>
        {!failed && <p>This reading is kept with your face checks. Delete this reading removes it.</p>}
      </div>
      {error && <p className="checkin-error" role="alert">{error}</p>}
      <div className="checkin-actions">
        {failed ? (
          <>
            {!saved.refused && <Button onClick={retry}>Try again</Button>}
            <Button variant={saved.refused ? "primary" : "secondary"} onClick={onLeave}>Close</Button>
          </>
        ) : (
          <>
            <Button busy={saving} disabled={deleting} onClick={onLeave}>Done</Button>
            <Button variant="secondary" busy={deleting} disabled={saving} onClick={remove}>Delete this reading</Button>
          </>
        )}
      </div>
    </>
  );
}
