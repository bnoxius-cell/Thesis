// The numbers of a class session on the teacher's device (plan 47, sections 2 and 3). Pure, so the
// server's tests can import it.

// The server's limits (server/utils/classSession.js; a test keeps them equal).
export const SESSION_NOTICE_VERSION = "2026-12-11.1";
export const SESSION_NOTE_MAX = 200;
export const MIN_SAMPLE_GAP_SECONDS = 5;
export const MAX_SESSION_MINUTES = 180;
export const MAX_BATCH = 40;
export const STALE_MINUTES = 30;
// The most ids GET /session-ids answers with.
export const SESSION_ID_CAP = 2000;

export const SESSION_ENGINE_VERSION = "face-api-1.7.15-session-1";
export const SAMPLE_SECONDS = 15;
export const FLUSH_SECONDS = 60;
// Off screen this long, a recording stops and saves instead of waiting paused.
export const AWAY_MINUTES = 5;

export const VIDEO_BITS_PER_SECOND = 750_000;
// How often the recorder hands over a piece of video to store.
export const CHUNK_MS = 5000;
// With room for less than this, a session starts without video.
export const MIN_ROOM_MINUTES = 30;
// With less than this left while recording, the video stops and the readings go on.
export const LOW_ROOM_BYTES = 50 * 1024 * 1024;
// Video formats to record in, best first. WebM leads because Chrome hands over MP4 about 14 s late, so a tab
// closed early would keep an empty video; Safari has only MP4.
export const MIME_TYPES = Object.freeze([
  "video/webm;codecs=vp8",
  "video/webm;codecs=vp9",
  "video/webm",
  "video/mp4;codecs=avc1",
  "video/mp4",
]);

// The first format the browser can record (`isTypeSupported` is MediaRecorder's), or null.
export const pickMimeType = (isTypeSupported) => MIME_TYPES.find((type) => isTypeSupported(type)) ?? null;

export const bytesPerMinute = () => (VIDEO_BITS_PER_SECOND / 8) * 60;

// Whole minutes of video that fit in `bytesFree`; null when the browser doesn't say how much is free.
export const minutesOfRoom = (bytesFree) => (bytesFree === null ? null : Math.floor(bytesFree / bytesPerMinute()));
