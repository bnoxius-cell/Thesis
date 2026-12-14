// Class sessions used to record video into this browser (plan 47). Nothing does now (plan 51), so whatever
// is left on the device is removed when Teaching or a class page opens. No server call.
import { useEffect } from "react";

const OLD_DATABASE = "stresscare-sessions";
const OLD_KEY = "stresscare-recorded-sessions";

let cleared = false;

// Once per page load. Deleting what isn't there does nothing.
function clearOldVideos() {
  if (cleared) return;
  cleared = true;
  try {
    // A delete blocked by another tab happens once that tab lets go; a failed one is tried again next load.
    indexedDB.deleteDatabase(OLD_DATABASE);
  } catch {
    // No IndexedDB here (some private windows), so no video either.
  }
  try {
    localStorage.removeItem(OLD_KEY);
  } catch {
    // No storage here, so nothing was saved.
  }
}

export function useOldVideoCleanup() {
  useEffect(clearOldVideos, []);
}
