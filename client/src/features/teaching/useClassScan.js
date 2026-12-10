import { useCallback, useEffect, useRef, useState } from "react";
import { matchScanFaces, saveScan } from "@/shared/api/classes";
import * as engine from "./engine";
import { runScan } from "./scanRun";

const PICK = { step: "pick" };

// The state of the scan screen. `step` is "pick" | "loading" | "analysing" | "review" | "saving" | "failed".
//   progress   { done, total } while faces are read
//   review     { url, matched } the pixelated image to show, in "review" and "saving"
//   failure    { kind, message? } in "failed" (copy.js SCAN_FAILURES)
//   saveError  a save that can be tried again, shown on the review
//   start(file), cancel() (back to "pick", dropping everything), save({ moment, note }) -> the answer, or null
// The class photo is only ever in a ref (scanRun.js) and is cleared on cancel, on leaving and after use.
export default function useClassScan(classId) {
  const [state, setState] = useState(PICK);
  const photoRef = useRef(null);
  const runRef = useRef(null);
  const draftRef = useRef(null);
  const mounted = useRef(true);

  const drop = useCallback(() => {
    runRef.current?.abort();
    engine.clearPhoto(photoRef.current);
    photoRef.current = null;
    draftRef.current = null;
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      drop();
    };
  }, [drop]);

  // The review image's address lasts as long as it can be on screen.
  const url = state.review?.url;
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const start = useCallback(async (file) => {
    drop();
    const controller = new AbortController();
    const { signal } = controller;
    runRef.current = controller;
    setState({ step: "loading" });
    const outcome = await runScan({
      file,
      signal,
      photoRef,
      engine,
      match: (body) => matchScanFaces(classId, body, { signal }),
      onStep: (next) => {
        if (!signal.aborted) setState(next);
      },
    });
    if (!outcome || signal.aborted) return;
    if (outcome.failure) return setState({ step: "failed", failure: outcome.failure });
    draftRef.current = outcome.draft;
    setState({ step: "review", review: { url: URL.createObjectURL(outcome.draft.blob), matched: outcome.draft.matched } });
  }, [classId, drop]);

  const cancel = useCallback(() => {
    drop();
    setState(PICK);
  }, [drop]);

  const save = useCallback(async ({ moment, note }) => {
    const draft = draftRef.current;
    if (!draft) return null;
    setState((prev) => ({ step: "saving", review: prev.review }));
    const form = new FormData();
    form.append("photo", draft.blob, "class-scan.jpg");
    form.append("matchToken", draft.matchToken);
    form.append("moment", moment);
    form.append("note", note.trim());
    form.append("results", JSON.stringify(draft.results));
    const { data, error, code } = await saveScan(classId, form);
    if (!mounted.current) return null;
    if (data) {
      draftRef.current = null;
      return data;
    }
    // The token is used up or someone's choice changed: only a new scan helps.
    if (code === "scan_again") {
      draftRef.current = null;
      setState({ step: "failed", failure: { kind: "stale", message: error } });
    } else {
      setState((prev) => ({ step: "review", review: prev.review, saveError: error }));
    }
    return null;
  }, [classId]);

  return { ...state, start, cancel, save };
}
