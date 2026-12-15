import { useCallback, useEffect, useRef, useState } from "react";
import { createLumaReader } from "./engine/brightness";
import { CameraError, attachCamera, detachCamera, openCamera, stopCamera } from "./engine/camera";
import { loadDetector } from "./engine/detector";
import { CHECK_MS } from "./engine/faceSignal";
import { sampleFace } from "./engine/sampler";
import { readSnapshot } from "./testProfileHistory";

const IDLE = Object.freeze({ status: "idle", progress: 0, hint: null, reading: null, failure: null });
const failed = (failure) => ({ ...IDLE, status: "failed", failure });
// A failure that isn't the camera's, by the step it happened in.
const FAILURE_AT = Object.freeze({ starting: "camera-failed", loading: "load-failed", sampling: "check-failed" });

// Runs one face check on the page's <video>. The camera is on only while a check runs: it stops when
// the check ends, on stop(), when the tab is hidden and when the component unmounts (so on any route
// change). Frames stay in memory; the only output is the reading's numbers.
//
// Render <video ref={videoRef} /> before calling start() (it shows the self-view; mirror it in CSS).
//   status    "idle" | "loading" (the models) | "starting" (asking for the camera) | "sampling" | "done" | "failed"
//   progress  0 to 1 while sampling
//   hint      while sampling: null | "ok" | "too-dark" | "no-face" (what the student can fix now)
//   reading   when done: { tension, blinkPerMin, quality, modelVersion }, the POST /api/face/readings
//             body (add checkIn to link it to a check-in)
//   failure   when failed: "no-camera" | "denied" | "camera-busy" | "camera-failed" | "load-failed" |
//             "too-dark" | "no-face" | "too-slow" | "interrupted" (tab hidden) | "check-failed"
//   start()   starts a check (again after done or failed); ignored while one runs
//   stop()    stops any check and goes back to idle
// Options: durationMs (default 20 s); onSample(sample) for every frame, for /dev/face only.
export default function useFaceCheck({ durationMs = CHECK_MS, onSample, snapshot = false } = {}) {
  const videoRef = useRef(null);
  const runRef = useRef(null);
  const onSampleRef = useRef(onSample);
  const [state, setState] = useState(IDLE);

  useEffect(() => {
    onSampleRef.current = onSample;
  });

  // Turns the camera off for this run. Safe to call more than once.
  const release = useCallback((run) => {
    stopCamera(run.stream);
    if (runRef.current === run) runRef.current = null;
    if (!runRef.current) detachCamera(videoRef.current);
  }, []);

  // Cancels the running check, if any, then shows `next` (nothing on unmount).
  const finish = useCallback((next) => {
    const run = runRef.current;
    if (run) {
      run.controller.abort();
      release(run);
    }
    if (next) setState(next);
  }, [release]);

  const stop = useCallback(() => finish(IDLE), [finish]);

  const start = useCallback(async () => {
    if (runRef.current) return;
    const run = { controller: new AbortController(), stream: null };
    runRef.current = run;
    const { signal } = run.controller;
    let step = "loading";
    setState({ ...IDLE, status: step });
    try {
      // The models come first, so the camera (and its light) never runs while we are still waiting on a
      // download. The empty video element is already on the page.
      const detect = await loadDetector();
      signal.throwIfAborted();

      step = "starting";
      setState({ ...IDLE, status: step });
      run.stream = await openCamera(signal);
      const video = videoRef.current;
      if (!video) throw new CameraError("camera-failed");
      await attachCamera(video, run.stream);
      signal.throwIfAborted();

      step = "sampling";
      if (snapshot) {
        run.detect = detect;
        setState({ ...IDLE, status: "preview" });
        return;
      }
      setState((current) => ({ ...current, status: step }));
      const result = await sampleFace({
        video,
        detect,
        readLuma: createLumaReader(),
        durationMs,
        signal,
        onFrame: ({ progress, hint, sample }) => {
          setState((current) => ({ ...current, progress, hint }));
          onSampleRef.current?.(sample);
        },
      });
      signal.throwIfAborted();
      release(run);
      setState(result.reading ? { ...IDLE, status: "done", progress: 1, reading: result.reading } : failed(result.failure));
    } catch (error) {
      // Stopped on purpose: whoever stopped it has already set the state.
      if (signal.aborted) return;
      release(run);
      console.error("Face check failed", error);
      setState(failed(error instanceof CameraError ? error.reason : FAILURE_AT[step]));
    }
  }, [durationMs, release, snapshot]);

  const takePicture = async () => {
    const run = runRef.current;
    if (!run?.detect) return;
    const detect = run.detect;
    run.detect = null;
    setState({ ...IDLE, status: "analyzing" });
    try {
      const video = videoRef.current;
      const frame = document.createElement("canvas");
      frame.width = video.videoWidth;
      frame.height = video.videoHeight;
      frame.getContext("2d").drawImage(video, 0, 0);
      stopCamera(run.stream);
      detachCamera(video);
      const result = await readSnapshot(frame, detect, createLumaReader());
      if (runRef.current !== run) return;
      finish(result.failure ? failed(result.failure) : { ...IDLE, status: "done", reading: result.reading });
    } catch {
      if (runRef.current === run) finish(failed("check-failed"));
    }
  };

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && runRef.current) finish(failed("interrupted"));
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      finish(null);
    };
  }, [finish]);

  return { ...state, videoRef, start, stop, takePicture };
}
