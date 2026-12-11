// The ids of the sessions this browser recorded (ids only), so only the device that recorded a video ever
// tells the server it went missing (plan 47, C2 trap 1). Kept in localStorage, which outlives IndexedDB being
// cleared on its own.
const KEY = "stresscare-recorded-sessions";

function readIds() {
  try {
    const ids = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

function writeIds(ids) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch (error) {
    console.warn("Class sessions: this browser didn't keep the list of recorded sessions", error);
  }
}

export function rememberRecorded(sessionId) {
  const ids = readIds();
  if (!ids.includes(sessionId)) writeIds([...ids, sessionId]);
}

export const wasRecordedHere = (sessionId) => readIds().includes(sessionId);

export function forgetRecorded(sessionId) {
  const ids = readIds();
  if (ids.includes(sessionId)) writeIds(ids.filter((id) => id !== sessionId));
}
