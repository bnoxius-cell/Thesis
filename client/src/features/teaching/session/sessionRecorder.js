// The photo taker of a class session once the camera is live (plan 51, section 1): the clock, a photo every
// interval until MAX_PHOTOS are held, sending them, the screen wake lock, and pausing whenever the page isn't
// on screen. No photo is taken in the background. No frame or per-face reading is ever kept here.
import { detachCamera, stopCamera } from "../../facecheck/engine/camera.js";
import { AWAY_MINUTES, MAX_PHOTOS, MAX_SESSION_MINUTES, RETRY_UPLOAD_SECONDS } from "./sessionRules.js";
import { takePhoto } from "./takePhoto.js";

const LIMIT_SECONDS = MAX_SESSION_MINUTES * 60;
const AWAY_MS = AWAY_MINUTES * 60 * 1000;

async function requestWakeLock() {
  try {
    return (await navigator.wakeLock?.request("screen")) ?? null;
  } catch (error) {
    console.warn("Class session: the screen may turn off while the camera is on", error);
    return null;
  }
}

// `queue` is photoQueue.js. `onChange(change)` gets { seconds } (since the camera opened, pauses included),
// { step: "paused" | "live" }, { taking } while a photo is being read, and after each one { nextT } (when the
// next is due, on the same clock) and { notRead } (that photo's `t` when no face could be read, else null).
// `onStop(reason)` asks the owner to stop: "limit", "ended" (the server closed the session), "gone", "away"
// (off screen for AWAY_MINUTES, or the camera was gone on coming back) or "cameraLost".
export function createSessionRecorder({ stream, video, intervalSeconds, queue, engine, onChange, onStop }) {
  const track = stream.getVideoTracks()[0];
  const timers = { photo: null, tick: null, retry: null, away: null };
  let startedAt = null;
  // When the next photo is due. It stays put while paused, so a photo that fell due is taken on return.
  let dueAt = null;
  // The AbortController of the photo being read.
  let run = null;
  let wakeLock = null;
  let stopping = null;
  let hiddenAt = null;

  const live = () => stopping === null;
  const seconds = () => Math.floor((Date.now() - startedAt) / 1000);

  function schedule() {
    clearTimeout(timers.photo);
    if (!live() || hiddenAt !== null || run || queue.count >= MAX_PHOTOS) return;
    timers.photo = setTimeout(shoot, Math.max(0, dueAt - Date.now()));
  }

  async function deliver() {
    const result = await queue.flush();
    if (!live()) return;
    clearTimeout(timers.retry);
    if (result === "ended" || result === "gone") onStop(result);
    else if (result === "failed") timers.retry = setTimeout(deliver, RETRY_UPLOAD_SECONDS * 1000);
    // A refused photo leaves room for another.
    else schedule();
  }

  async function shoot() {
    const current = new AbortController();
    run = current;
    const attemptAt = Date.now();
    onChange({ taking: true });
    let photo = null;
    try {
      photo = await takePhoto({ video, t: seconds(), engine, signal: current.signal });
    } catch {
      // A frame that couldn't be read gives no photo this time. Not logged: the error could carry frame data.
    }
    // Paused or stopped meanwhile: that photo is dropped.
    if (run !== current) return;
    run = null;
    dueAt = attemptAt + intervalSeconds * 1000;
    if (photo?.image) {
      queue.add(photo);
      deliver();
    }
    onChange({
      taking: false,
      notRead: photo && !photo.image ? photo.counts.t : null,
      nextT: Math.round((dueAt - startedAt) / 1000),
    });
    schedule();
  }

  function cancelPhoto() {
    clearTimeout(timers.photo);
    if (!run) return;
    run.abort();
    run = null;
    onChange({ taking: false });
  }

  function tick() {
    const now = seconds();
    onChange({ seconds: now });
    if (now >= LIMIT_SECONDS) onStop("limit");
  }

  async function keepAwake() {
    const lock = await requestWakeLock();
    if (live()) wakeLock = lock;
    else lock?.release().catch(() => {});
  }

  function pause() {
    if (!live() || hiddenAt !== null) return;
    hiddenAt = Date.now();
    cancelPhoto();
    // Timers are slowed down in the background, so resume() checks the time as well.
    timers.away = setTimeout(() => onStop("away"), AWAY_MS);
    onChange({ step: "paused" });
  }

  function resume() {
    if (!live() || hiddenAt === null) return;
    clearTimeout(timers.away);
    if (Date.now() - hiddenAt >= AWAY_MS || track.readyState !== "live") {
      onStop("away");
      return;
    }
    hiddenAt = null;
    video.play().catch(() => {});
    // The browser lets go of the wake lock whenever the page is hidden.
    keepAwake();
    schedule();
    onChange({ step: "live" });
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
      startedAt = Date.now();
      dueAt = startedAt;
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("beforeunload", onBeforeUnload);
      track.addEventListener("ended", onTrackEnded);
      timers.tick = setInterval(tick, 1000);
      keepAwake();
      if (document.hidden) pause();
      else schedule();
    },
    // Turns the camera off at once and resolves with { waiting } (photos still unsent) after one last send.
    // Calling it again answers the same promise.
    stop() {
      if (stopping) return stopping;
      // Set first, so nothing below or in flight schedules another photo.
      stopping = queue.flush()
        .then(() => (queue.waiting ? queue.flush() : null))
        .then(() => ({ waiting: queue.waiting }));
      cancelPhoto();
      Object.values(timers).forEach((timer) => clearTimeout(timer));
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
      track.removeEventListener("ended", onTrackEnded);
      wakeLock?.release().catch(() => {});
      stopCamera(stream);
      detachCamera(video);
      return stopping;
    },
  };
}
