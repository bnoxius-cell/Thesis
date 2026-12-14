import { useCallback, useEffect, useRef, useState } from "react";
import { startSession } from "@/shared/api/classes";
import { attachCamera, openCamera, stopCamera } from "@/features/facecheck";
import * as engine from "../engine";
import { closeSession } from "./closeSession";
import { createPhotoQueue } from "./photoQueue";
import { saveFailedLine } from "./sessionCopy";
import { createSessionRecorder } from "./sessionRecorder";
import { SESSION_ENGINE_VERSION, SESSION_NOTICE_VERSION } from "./sessionRules";

// The rear camera when there is one, as large as it gives: faces across a classroom are small.
const CAMERA = {
  audio: false,
  video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
};

// A session that stopped on its own ends on this failure screen once saved (sessionCopy.js
// SESSION_FAILURES); a stop by the teacher, or at the time limit, opens the report.
const STOPPED_SCREENS = { ended: "ended", away: "away", cameraLost: "cameraLost" };
// What closeSession's answer shows, other than "saved".
const CLOSE_FAILURES = { deleted: "nothingRead", gone: "gone", failed: "saveFailed" };

// The class session screen's state (plan 51, batch C1). `step` is "ready" | "starting" | "loading" |
// "live" | "paused" | "saving" | "done" | "failed".
//   choice       { note, intervalSeconds } of the last start
//   startError   a refused start the teacher can try again, shown on "ready"
//   seconds, photos, taking, nextT, notRead, notice   what the recorder and photo queue report
//   failure      { kind, message? } in "failed" (sessionCopy.js SESSION_FAILURES)
//   sessionId    once the server has the session
//   start({ note, intervalSeconds }), restart() (the last start again), stop(), retrySave()
// The camera opens only after the server answered 201. Every way out turns the camera off; leaving the
// screen while the camera is on stops and saves in the background.
export default function useSessionRecorder(classId, videoRef) {
  const [state, setState] = useState({ step: "ready" });
  const mounted = useRef(true);
  const startRef = useRef(null);
  const lastStart = useRef(null);
  // { sessionId, queue, recorder, reason } of the session this screen holds; it stays after a failed save so
  // "Try again" can send it.
  const sessionRef = useRef(null);

  const update = useCallback((change) => {
    if (mounted.current) setState((current) => ({ ...current, ...change }));
  }, []);

  // Ends the held session on the server, unless a photo is still unsent, and shows how it went.
  const close = useCallback(async () => {
    const { sessionId, queue, reason } = sessionRef.current;
    update({ step: "saving" });
    const { waiting } = queue;
    const outcome = waiting ? "failed" : await closeSession({ classId, sessionId });
    if (outcome !== "failed") sessionRef.current = null;
    if (outcome === "saved") {
      const screen = STOPPED_SCREENS[reason];
      update(screen ? { step: "failed", failure: { kind: screen } } : { step: "done" });
    } else {
      const message = outcome === "failed" ? saveFailedLine(waiting) : undefined;
      update({ step: "failed", failure: { kind: CLOSE_FAILURES[outcome], message } });
    }
  }, [classId, update]);

  // `reason` is null for the teacher's Stop, else why the recorder stopped (sessionRecorder.js onStop).
  const finish = useCallback(async (reason = null) => {
    const session = sessionRef.current;
    if (!session?.recorder) return;
    const stopping = session.recorder.stop();
    session.recorder = null;
    session.reason = reason;
    update({ step: "saving" });
    await stopping;
    await close();
  }, [close, update]);

  const retrySave = useCallback(async () => {
    if (!sessionRef.current) return;
    update({ step: "saving" });
    await sessionRef.current.queue.flush();
    await close();
  }, [close, update]);

  // A start that never took a photo: the camera goes off, and the server drops the empty session.
  const abandon = useCallback(async (stream) => {
    stopCamera(stream);
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    await closeSession({ classId, sessionId: session.sessionId });
  }, [classId]);

  const fail = useCallback((failure) => update({ step: "failed", failure }), [update]);

  const start = useCallback(async (choice) => {
    const controller = new AbortController();
    const { signal } = controller;
    startRef.current = controller;
    lastStart.current = choice;
    update({
      step: "starting", choice, startError: null, failure: null, seconds: 0, photos: [], taking: false,
      nextT: null, notRead: null, notice: null,
    });

    const { data, error, code } = await startSession(classId, {
      noticeConfirmed: true,
      noticeVersion: SESSION_NOTICE_VERSION,
      engineVersion: SESSION_ENGINE_VERSION,
      intervalSeconds: choice.intervalSeconds,
      note: choice.note,
    });
    if (!data) {
      if (code === "mode_gap") fail({ kind: "gap", message: error });
      else update({ step: "ready", startError: error });
      return undefined;
    }

    const { id: sessionId } = data.session;
    const queue = createPhotoQueue({ classId, sessionId, onChange: update });
    sessionRef.current = { sessionId, queue, recorder: null };
    update({ sessionId });
    if (signal.aborted) return abandon(null);

    let stream = null;
    // Leaving while the face reader loads turns the camera off then, not once it has loaded.
    const stopOnAbort = () => stopCamera(stream);
    try {
      stream = await openCamera(signal, CAMERA);
      signal.addEventListener("abort", stopOnAbort, { once: true });
      update({ step: "loading" });
      await attachCamera(videoRef.current, stream);
      await engine.loadMoodModels();
      signal.throwIfAborted();
      signal.removeEventListener("abort", stopOnAbort);
    } catch (startError) {
      await abandon(stream);
      if (signal.aborted) return undefined;
      // A camera error names its reason; anything else here is the face reader not loading.
      return fail({ kind: startError.reason ?? "engine" });
    }

    const recorder = createSessionRecorder({
      stream, video: videoRef.current, intervalSeconds: choice.intervalSeconds, queue, engine,
      onChange: update, onStop: finish,
    });
    sessionRef.current.recorder = recorder;
    update({ step: "live" });
    recorder.start();
    return undefined;
  }, [abandon, classId, fail, finish, update, videoRef]);

  const restart = useCallback(() => start(lastStart.current), [start]);

  // Unsent photos are only in memory, so closing the tab now would lose them.
  const holding = state.step === "saving" || state.failure?.kind === "saveFailed";
  useEffect(() => {
    if (!holding) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [holding]);

  // Leaving the screen calls off a start on its way and stops and saves a live session.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      startRef.current?.abort();
      finish();
    };
  }, [finish]);

  return { ...state, start, restart, stop: finish, retrySave };
}
