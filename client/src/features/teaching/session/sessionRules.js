// The numbers of a class session on the teacher's device (plans 47 and 51). Pure, so the server's tests can
// import it.

// The server's limits (server/utils/classSession.js; a test keeps them equal).
export const SESSION_NOTICE_VERSION = "2026-12-11.1";
export const SESSION_NOTE_MAX = 200;
export const MAX_SESSION_MINUTES = 180;
export const PHOTO_INTERVALS = Object.freeze([30, 60, 120, 300, 600]);
export const MAX_PHOTOS = 3;
// server/utils/classScan.js
export const PHOTO_DAYS = 30;

export const DEFAULT_INTERVAL = 300;
export const SESSION_ENGINE_VERSION = "face-api-1.7.15-session-2";
// A photo the server couldn't be reached for is sent again after this long.
export const RETRY_UPLOAD_SECONDS = 15;
// Off screen this long, the camera stops instead of waiting paused.
export const AWAY_MINUTES = 5;

// "30 s", "1 min", "5 min".
export const intervalLabel = (seconds) => (seconds < 60 ? `${seconds} s` : `${seconds / 60} min`);
