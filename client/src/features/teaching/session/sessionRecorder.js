// A recording once the camera is live (plan 47, sections 2.1 to 3.2): the recorded-time clock (pauses left
// out), the reading loop, sending readings every minute, the video and its room, the screen wake lock, and
// pausing whenever the page isn't on screen. Nothing records in the background. No frame or per-face
// reading is ever kept here: only the counts of each reading.
import { detachCamera, stopCamera } from "../../facecheck/engine/camera.js";
import { AWAY_MINUTES, FLUSH_SECONDS, LOW_ROOM_BYTES, MAX_SESSION_MINUTES, MIN_SAMPLE_GAP_SECONDS, SAMPLE_SECONDS } from "./sessionRules.js";
import { CHANGE_KEEP_SECONDS } from "./sessionReport.js";
import { takeSample } from "./takeSample.js";
import { createVideoWriter } from "./videoWriter.js";
import { storageRoom } from "./videoStore.js";

// A slow device starts the next reading this long after the last one ended, so the readings never overlap
// and the page stays responsive.
const REST_MS = 2000;
const ROOM_CHECK_MS = 60 * 1000;
const LIMIT_SECONDS = MAX_SESSION_MINUTES * 60;
const AWAY_MS = AWAY_MINUTES * 60 * 1000;

// Milliseconds of recorded time: it runs only between resume() and pause().
function createClock() {
  let banked = 0;
  let since = null;
  return {
    get running() {
      return since !== null;
    },
    ms: () => banked + (since === null ? 0 : performance.now() - since),
    resume() {
      since ??= performance.now();
    },
    pause() {
      if (since === null) return;
      banked += performance.now() - since;
      since = null;
    },
  };
}

async function requestWakeLock() {
  try {
    return (await navigator.wakeLock?.request("screen")) ?? null;
  } catch (error) {
    console.warn("Class session: the screen may turn off while recording", error);
    return null;
  }
}

// `onChange(change)` gets { seconds }, { recent } (the counts of the last few minutes' readings, oldest
// first), { step: "paused" | "recording" } and { videoNote: { stoppedAt } } (a Date). `onStop(reason)` asks
// the owner to stop: "limit", "ended" (the server closed the session), "gone", "away" (off screen for
// AWAY_MINUTES, or the camera was gone on coming back) or "cameraLost". Throws from the constructor when
// the browser can't record video in `mimeType`.
export function createSessionRecorder({ stream, video, sessionId, mimeType, queue, engine, onChange, onStop }) {
  const track = stream.getVideoTracks()[0];
  const clock = createClock();
  const timers = { sample: null, tick: null, flush: null, room: null, away: null };
  let sampleRun = null;
  let lastStartMs = null;
  let lastT = null;
  // The last few minutes of readings' counts, for the live panel's comparison.
  let recent = [];
  let videoSeconds = null;
  let wakeLock = null;
  let stopping = null;
  // Wall-clock time the page went off screen, so time asleep counts too.
  let hiddenAt = null;

  const live = () => stopping === null;
  const seconds = () => clock.ms() / 1000;

  // Also runs once the writer has stopped by itself on a failed write.
  function stopVideo() {
    if (videoSeconds !== null) return;
    videoSeconds = Math.floor(seconds());
    if (writer.active) writer.stop();
    onChange({ videoNote: { stoppedAt: new Date() } });
  }

  const writer = mimeType ? createVideoWriter({ stream, sessionId, mimeType, onFailed: stopVideo }) : null;

  function schedule() {
    if (!live() || !clock.running) return;
    const delay = lastStartMs === null ? 0 : Math.max(SAMPLE_SECONDS * 1000 - (clock.ms() - lastStartMs), REST_MS);
    timers.sample = setTimeout(sample, delay);
  }

  async function sample() {
    timers.sample = null;
    const t = Math.floor(seconds());
    // The server wants readings at least MIN_SAMPLE_GAP_SECONDS apart in recorded time.
    if (lastT !== null && t - lastT < MIN_SAMPLE_GAP_SECONDS) {
      timers.sample = setTimeout(sample, (lastT + MIN_SAMPLE_GAP_SECONDS - t) * 1000);
      return;
    }
    const run = new AbortController();
    sampleRun = run;
    lastStartMs = clock.ms();
    let counts = null;
    try {
      counts = await takeSample({ video, t, engine, signal: run.signal });
    } catch {
      // A frame that couldn't be read gives no reading this time. Not logged: the error could carry frame data.
    }
    // Paused or stopped meanwhile: that reading is dropped.
    if (sampleRun !== run) return;
    sampleRun = null;
    if (counts) {
      lastT = t;
      queue.add(counts);
      recent = [...recent.filter((kept) => kept.t > t - CHANGE_KEEP_SECONDS), counts];
      onChange({ recent });
    }
    schedule();
  }

  function cancelSample() {
    clearTimeout(timers.sample);
    timers.sample = null;
    sampleRun?.abort();
    sampleRun = null;
  }

  function tick() {
    const now = Math.floor(seconds());
    onChange({ seconds: now });
    if (now >= LIMIT_SECONDS) onStop("limit");
  }

  async function flush() {
    const result = await queue.flush();
    if (live() && (result === "ended" || result === "gone")) onStop(result);
  }

  async function checkRoom() {
    if (!writer?.active) return;
    const { free } = await storageRoom();
    if (free !== null && free < LOW_ROOM_BYTES) stopVideo();
  }

  async function keepAwake() {
    const lock = await requestWakeLock();
    if (live()) wakeLock = lock;
    else lock?.release().catch(() => {});
  }

  function pause() {
    if (!live() || !clock.running) return;
    clock.pause();
    cancelSample();
    writer?.pause();
    flush();
    hiddenAt = Date.now();
    // Timers are slowed down in the background, so resume() checks the time as well.
    timers.away = setTimeout(() => onStop("away"), AWAY_MS);
    onChange({ step: "paused" });
  }

  function resume() {
    if (!live() || clock.running) return;
    clearTimeout(timers.away);
    const awayMs = hiddenAt === null ? 0 : Date.now() - hiddenAt;
    hiddenAt = null;
    if (awayMs >= AWAY_MS || track.readyState !== "live") {
      onStop("away");
      return;
    }
    clock.resume();
    writer?.resume();
    video.play().catch(() => {});
    // The browser lets go of the wake lock whenever the page is hidden.
    keepAwake();
    schedule();
    onChange({ step: "recording" });
  }

  const onVisibility = () => (document.hidden ? pause() : resume());
  const onTrackEnded = () => {
    if (!document.hidden) onStop("cameraLost");
  };
  const onBeforeUnload = (event) => {
    event.preventDefault();
    event.returnValue = "";
  };

  return {
    start() {
      writer?.start();
      clock.resume();
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("beforeunload", onBeforeUnload);
      track.addEventListener("ended", onTrackEnded);
      timers.tick = setInterval(tick, 1000);
      timers.flush = setInterval(flush, FLUSH_SECONDS * 1000);
      timers.room = setInterval(checkRoom, ROOM_CHECK_MS);
      keepAwake();
      schedule();
      if (document.hidden) pause();
    },
    // Turns the camera off at once and resolves with { videoSeconds, seconds } (recorded time) once the
    // video's last piece is stored. Calling it again answers the same promise.
    stop() {
      if (stopping) return stopping;
      clock.pause();
      cancelSample();
      Object.values(timers).forEach((timer) => clearInterval(timer));
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
      track.removeEventListener("ended", onTrackEnded);
      wakeLock?.release().catch(() => {});
      const recorded = Math.floor(seconds());
      if (videoSeconds === null) videoSeconds = recorded;
      const videoDone = writer ? writer.stop() : Promise.resolve();
      stopCamera(stream);
      detachCamera(video);
      stopping = videoDone.then(() => ({ videoSeconds, seconds: recorded }));
      return stopping;
    },
  };
}
