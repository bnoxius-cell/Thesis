import { useCallback, useEffect, useRef, useState } from "react";
import { saveMood } from "@/shared/api/classes";
import { MOOD_NOTICE_VERSION } from "./copy";
import * as engine from "./engine";
import { MOOD_ENGINE_VERSION } from "./engine/moodBands";
import { runMood } from "./moodRun";

const CONFIRM = { step: "confirm" };

// The state of the class mood screen. `step` is "confirm" | "pick" | "loading" | "reading" | "result" |
// "saving" | "failed".
//   progress   { done, total } while models load and while faces are read
//   result     { counts }, in "result" and "saving": nothing about any one face is ever in state
//   failure    { kind, message? } in "failed" (copy.js MOOD_FAILURES)
//   saveError  a save that can be tried again, shown on the result
//   confirm()  the notice is ticked; start(file); restart() back to "confirm", dropping everything;
//   save({ moment, note }) -> true once the totals are kept
// The class photo is only ever in a ref (moodRun.js) and is cleared on cancel, on leaving and after use.
export default function useClassMood(classId) {
  const [state, setState] = useState(CONFIRM);
  const photoRef = useRef(null);
  const runRef = useRef(null);
  const mounted = useRef(true);

  const drop = useCallback(() => {
    runRef.current?.abort();
    engine.clearPhoto(photoRef.current);
    photoRef.current = null;
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      drop();
    };
  }, [drop]);

  const confirm = useCallback(() => setState({ step: "pick" }), []);

  const restart = useCallback(() => {
    drop();
    setState(CONFIRM);
  }, [drop]);

  const start = useCallback(async (file) => {
    drop();
    const controller = new AbortController();
    const { signal } = controller;
    runRef.current = controller;
    setState({ step: "loading" });
    const outcome = await runMood({
      file,
      signal,
      photoRef,
      engine,
      onStep: (next) => {
        if (!signal.aborted) setState(next);
      },
    });
    if (!outcome || signal.aborted) return;
    if (outcome.failure) setState({ step: "failed", failure: outcome.failure });
    else setState({ step: "result", result: { counts: outcome.counts } });
  }, [drop]);

  const counts = state.result?.counts;
  const save = useCallback(async ({ moment, note }) => {
    if (!counts) return false;
    setState({ step: "saving", result: { counts } });
    // The teacher can only get here after ticking every point of the notice.
    const { data, error, code } = await saveMood(classId, {
      noticeConfirmed: true,
      noticeVersion: MOOD_NOTICE_VERSION,
      moment,
      note: note.trim(),
      counts,
      engineVersion: MOOD_ENGINE_VERSION,
    });
    if (!mounted.current) return false;
    if (data) return true;
    if (code === "mode_gap") setState({ step: "failed", failure: { kind: "gap", message: error } });
    else setState({ step: "result", result: { counts }, saveError: error });
    return false;
  }, [classId, counts]);

  return { ...state, confirm, start, restart, save };
}
