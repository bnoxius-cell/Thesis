import { useCallback, useState } from "react";
import { submitSurvey } from "@/shared/api/surveys";
import { useAuth } from "@/pages/authentication/AuthContext";
import { QUESTIONNAIRES } from "./questionnaires";

const NO_TICKS = { honest: false, notDiagnosis: false };
const TICK_BOTH = "Please tick both boxes to start.";

// The state of one check-in. Nothing is saved until the last answer is in and the student asks for the
// result, so leaving earlier throws the answers away. The state is fresh on every mount, so every
// check-in (a direct link included) starts at the gate with both boxes empty.
//   step          -1 is the gate, 0 and up are the questions
//   ticks         the gate's two boxes; acknowledged is true once both are ticked
//   gateNotice    why Start didn't go, or why the server sent the student back to the gate
//   answers       one picked value per question, null while unanswered
//   score         the server's score once it is saved (the result screen); null before
//   savedId       the saved check-in's id, for linking a face check to it; null before
//   saving        true while the answers are going up; error says why the last try failed
export default function useCheckIn(kind) {
  const { getUserData } = useAuth();
  const { questions } = QUESTIONNAIRES[kind];
  const [step, setStep] = useState(-1);
  const [ticks, setTicks] = useState(NO_TICKS);
  const [gateNotice, setGateNotice] = useState("");
  const [answers, setAnswers] = useState(() => Array(questions.length).fill(null));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [score, setScore] = useState(null);
  const [savedId, setSavedId] = useState(null);
  const acknowledged = ticks.honest && ticks.notDiagnosis;

  const tick = useCallback((key, value) => {
    setTicks((current) => ({ ...current, [key]: value }));
    setGateNotice("");
  }, []);

  const choose = useCallback((value) => {
    setAnswers((list) => list.map((picked, i) => (i === step ? value : picked)));
    setError("");
  }, [step]);

  const submit = useCallback(async () => {
    if (saving || score !== null || answers.includes(null)) return;
    if (!acknowledged) return setStep(-1);
    setSaving(true);
    setError("");
    const { data, error: failure, code } = await submitSurvey(kind, answers, { acknowledged });
    setSaving(false);
    if (code === "needs_ack") {
      setGateNotice(failure);
      setStep(-1);
      return;
    }
    if (failure) {
      setError(failure);
      // Taken elsewhere in the meantime: reload the account so the screen shows the wait.
      if (code === "retake_blocked") getUserData();
      return;
    }
    setScore(data.score);
    setSavedId(data.id);
    getUserData(); // so the cards, Home and the week read the new score
  }, [saving, score, answers, acknowledged, kind, getUserData]);

  const next = useCallback(() => {
    if (step === questions.length - 1) submit();
    else setStep((s) => s + 1);
  }, [step, questions.length, submit]);

  const back = useCallback(() => setStep((s) => Math.max(-1, s - 1)), []);

  // The only way to question 1. Without both ticks it stays on the gate and says why.
  const start = useCallback(() => {
    if (!acknowledged) return setGateNotice(TICK_BOTH);
    setGateNotice("");
    setStep(0);
  }, [acknowledged]);

  return {
    step, ticks, acknowledged, gateNotice, answers, saving, error, score, savedId,
    tick, choose, next, back, start, count: questions.length,
  };
}
