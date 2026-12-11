import { useCallback, useEffect, useRef, useState } from "react";
import { startSession } from "@/shared/api/classes";
import { attachCamera, openCamera, stopCamera } from "@/features/facecheck";
import { useAuth } from "@/pages/authentication/AuthContext";
import * as engine from "../engine";
import { closeSession } from "./closeSession";
import { deviceLabel, isSafari } from "./deviceLabel";
import { rememberRecorded } from "./recordedHere";
import { nothingReadMessage } from "./sessionCopy";
import { createSampleQueue } from "./sampleQueue";
import { createSessionRecorder } from "./sessionRecorder";
import { holdLock } from "./sessionLock";
import {
  MIN_ROOM_MINUTES, SESSION_ENGINE_VERSION, SESSION_NOTICE_VERSION, minutesOfRoom, pickMimeType,
} from "./sessionRules";
import { askPersist, beginRecording, openStore, storageRoom } from "./videoStore";

// The rear camera when there is one, as large as it gives: faces across a classroom are small.
const CAMERA = {
  audio: false,
  video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
};

// A recording that stopped on its own ends on this failure screen once saved (sessionCopy.js
// SESSION_FAILURES); a stop by the teacher, or at the time limit, opens the report.
const STOPPED_SCREENS = { ended: "ended", away: "away", cameraLost: "cameraLost" };
// What closeSession's answer shows, other than "saved".
const CLOSE_FAILURES = { deleted: "nothingRead", gone: "gone", failed: "saveFailed" };

const browserFormat = () =>
  typeof MediaRecorder === "undefined" ? null : pickMimeType((type) => MediaRecorder.isTypeSupported(type));

// What the before-recording screen needs: { withVideo, reason ("space" | "noVideo" | null), minutes
// (null when unknown), persisted, safari }.
async function checkRoom() {
  const [{ free, persisted }, storeOpens] = await Promise.all([
    storageRoom(),
    openStore().then(() => true, () => false),
  ]);
  const minutes = minutesOfRoom(free);
  let reason = null;
  if (!browserFormat() || !storeOpens) reason = "noVideo";
  else if (minutes !== null && minutes < MIN_ROOM_MINUTES) reason = "space";
  return { withVideo: !reason, reason, minutes, persisted, safari: isSafari(navigator.userAgent) };
}

// The class session screen's state (plan 47, C1). `step` is "checking" | "ready" | "starting" | "loading" |
// "recording" | "paused" | "saving" | "done" | "failed".
//   room         checkRoom()'s answer, from "ready" on
//   startError   a refused start the teacher can try again, shown on "ready"
//   seconds      recorded time, pauses left out
//   recent       the counts of the last few minutes' readings ({ t, relaxed, neutral, tense, unsure,
//                smiling }, oldest first; sessionReport.js CHANGE_KEEP_SECONDS), empty before the first
//   videoNote    { stoppedAt } when the video stopped for room, { notKept: true } when it couldn't be kept
//   failure      { kind, message? } in "failed" (sessionCopy.js SESSION_FAILURES)
//   sessionId    once the server has the session
//   start({ note, withVideo }), restart(changes) (the last start again, with `changes`), stop(), retrySave()
// The camera opens only after the server answered 201. Every way out turns the camera off; leaving the
// screen while recording stops and saves in the background.
export default function useSessionRecorder(classId, videoRef) {
  const { userData } = useAuth();
  const userId = userData?._id;
  const [state, setState] = useState({ step: "checking" });
  const mounted = useRef(true);
  const startRef = useRef(null);
  const lastStart = useRef(null);
  // { sessionId, queue, releaseLock, recorder, videoSeconds, seconds, reason } of the session this screen
  // holds; it stays after a failed save so "Try again" can send it.
  const sessionRef = useRef(null);

  const update = useCallback((change) => {
    if (mounted.current) setState((current) => ({ ...current, ...change }));
  }, []);

  useEffect(() => {
    checkRoom().then((room) => update({ step: "ready", room }));
  }, [update]);

  // Ends the held session on the server and shows how it went. Another tab's recovery may take over once
  // the lock is let go, which is safe: ending a session twice answers the same.
  const close = useCallback(async () => {
    const session = sessionRef.current;
    update({ step: "saving" });
    const outcome = await closeSession({ classId, sessionId: session.sessionId, queue: session.queue, seconds: session.videoSeconds });
    session.releaseLock();
    if (outcome !== "failed") sessionRef.current = null;
    if (outcome === "saved") {
      const screen = STOPPED_SCREENS[session.reason];
      update(screen ? { step: "failed", failure: { kind: screen } } : { step: "done" });
    } else {
      const message = outcome === "deleted" ? nothingReadMessage(session.seconds) : undefined;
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
    const { videoSeconds, seconds } = await stopping;
    session.videoSeconds = videoSeconds;
    session.seconds = seconds;
    await close();
  }, [close, update]);

  const retrySave = useCallback(() => (sessionRef.current ? close() : undefined), [close]);

  // A start that never recorded: the camera goes off, and the server drops a session without readings.
  const abandon = useCallback(async (stream) => {
    stopCamera(stream);
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    await closeSession({ classId, sessionId: session.sessionId, queue: session.queue });
    session.releaseLock();
  }, [classId]);

  const fail = useCallback((failure) => update({ step: "failed", failure }), [update]);

  const start = useCallback(async ({ note, withVideo }) => {
    const controller = new AbortController();
    const { signal } = controller;
    startRef.current = controller;
    lastStart.current = { note, withVideo };
    let mimeType = withVideo ? browserFormat() : null;
    update({ step: "starting", startError: null, failure: null, videoNote: null, recent: [], seconds: 0 });

    const { data, error, code } = await startSession(classId, {
      noticeConfirmed: true,
      noticeVersion: SESSION_NOTICE_VERSION,
      engineVersion: SESSION_ENGINE_VERSION,
      device: deviceLabel(navigator.userAgent),
      withVideo: Boolean(mimeType),
      note,
    });
    if (!data) {
      if (code === "mode_gap") fail({ kind: "gap", message: error });
      else if (code === "already_recording") fail({ kind: "already", message: error });
      else update({ step: "ready", startError: error });
      return;
    }

    const { id: sessionId, startedAt } = data.session;
    rememberRecorded(sessionId);
    sessionRef.current = {
      sessionId, queue: createSampleQueue({ classId, sessionId }), releaseLock: holdLock(sessionId), recorder: null,
    };
    update({ sessionId });
    try {
      // Also without video: recovery finds an unfinished session by this row.
      await beginRecording({ sessionId, userId, classId, mimeType, startedAt });
    } catch (storeError) {
      console.warn("Class session: this browser didn't keep the recording", storeError);
      if (mimeType) update({ videoNote: { notKept: true } });
      mimeType = null;
    }
    if (signal.aborted) return abandon(null);
    if (mimeType && !state.room?.persisted) askPersist();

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

    let recorder;
    try {
      recorder = createSessionRecorder({
        stream, video: videoRef.current, sessionId, mimeType, queue: sessionRef.current.queue, engine,
        onChange: update, onStop: finish,
      });
    } catch (recordError) {
      console.warn("Class session: this browser can't record video", recordError);
      await abandon(stream);
      return fail({ kind: "noVideo" });
    }
    sessionRef.current.recorder = recorder;
    update({ step: "recording" });
    recorder.start();
    return undefined;
  }, [abandon, classId, fail, finish, state.room, update, userId, videoRef]);

  const restart = useCallback((changes = {}) => start({ ...lastStart.current, ...changes }), [start]);

  // Leaving the screen calls off a start on its way and stops and saves a recording.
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
