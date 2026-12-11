// One lock per session across this browser's tabs (Web Locks API): the tab recording a session holds it,
// so another tab's recovery never ends a session that is still being recorded.
const lockName = (sessionId) => `stresscare-session-${sessionId}`;
const locks = () => globalThis.navigator?.locks;

// Holds the session's lock until the returned function is called.
export function holdLock(sessionId) {
  if (!locks()) return () => {};
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  locks().request(lockName(sessionId), () => held).catch((error) => {
    console.warn("Class session: the recording lock wasn't taken", error);
  });
  return release;
}

// Runs `work()` only while no tab holds the session's lock. Without the Web Locks API nothing runs: a
// recording in another tab can't be told apart from a closed one.
export async function whenFree(sessionId, work) {
  if (!locks()) return;
  await locks().request(lockName(sessionId), { ifAvailable: true }, (lock) => (lock ? work() : null));
}
