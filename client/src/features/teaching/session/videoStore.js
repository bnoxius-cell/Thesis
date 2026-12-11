// A class session's video and unsent readings, kept in this browser's IndexedDB (plan 47, section 3.2).
// The video never leaves the device. Where there is no database (some private windows), reads come back
// empty and writes do nothing; only openStore and beginRecording say so, by rejecting with VideoStoreError.

const DB_NAME = "stresscare-sessions";
const DB_VERSION = 1;
const RECORDINGS = "recordings";
const CHUNKS = "chunks";
const PENDING = "pending";
const KEY_PATHS = { [RECORDINGS]: "sessionId", [CHUNKS]: ["sessionId", "seq"], [PENDING]: ["sessionId", "t"] };

export class VideoStoreError extends Error {
  constructor(cause) {
    super("The video can't be stored on this device.", { cause });
    this.name = "VideoStoreError";
  }
}

let opening = null;

export function openStore() {
  opening ??= new Promise((resolve, reject) => {
    // Throws, and so rejects, where there is no IndexedDB at all.
    const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      Object.entries(KEY_PATHS).forEach(([name, keyPath]) => request.result.createObjectStore(name, { keyPath }));
    };
    request.onsuccess = () => {
      request.result.onclose = () => {
        opening = null;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch((cause) => {
    opening = null;
    throw new VideoStoreError(cause);
  });
  return opening;
}

// Runs `work(store)` in one transaction and answers its request's result once everything is committed.
// A refused write (no room, no Blob support) rejects with VideoStoreError and nothing is kept.
function transact(db, names, mode, work) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(names, mode);
    let request;
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onabort = () => reject(new VideoStoreError(transaction.error));
    try {
      request = work((name) => transaction.objectStore(name));
    } catch (error) {
      transaction.abort();
      reject(new VideoStoreError(error));
    }
  });
}

// `transact`, answering `empty` where there is no database.
async function inStore(names, mode, work, empty) {
  let db;
  try {
    db = await openStore();
  } catch {
    return empty;
  }
  return transact(db, names, mode, work);
}

// Every [sessionId, n] key of one session: an array sorts after every number.
const keysOf = (sessionId) => IDBKeyRange.bound([sessionId], [sessionId, []]);

// Calls `change(row)` on a recording that is still there; one that was deleted stays deleted.
function withRecording(store, sessionId, change) {
  const read = store(RECORDINGS).get(sessionId);
  read.onsuccess = () => {
    if (read.result) change(read.result);
  };
}

// `meta` is { sessionId, userId, classId, mimeType, startedAt }. A small Blob is written and removed
// first: some private windows open the database and then refuse Blobs.
export async function beginRecording(meta) {
  const db = await openStore();
  await transact(db, [RECORDINGS, CHUNKS], "readwrite", (store) => {
    store(CHUNKS).put({ sessionId: meta.sessionId, seq: -1, blob: new Blob(["."]) });
    store(CHUNKS).delete([meta.sessionId, -1]);
    store(RECORDINGS).put({ ...meta, bytes: 0, seconds: 0, complete: false });
  });
}

export const addChunk = (sessionId, seq, blob) => inStore([RECORDINGS, CHUNKS], "readwrite", (store) => {
  withRecording(store, sessionId, (row) => {
    store(CHUNKS).put({ sessionId, seq, blob });
    store(RECORDINGS).put({ ...row, bytes: row.bytes + blob.size });
  });
});

export const endRecording = (sessionId, { seconds }) => inStore([RECORDINGS], "readwrite", (store) => {
  withRecording(store, sessionId, (row) => store(RECORDINGS).put({ ...row, seconds, complete: true }));
});

// The recording's row, or null (also where there is no database).
export const getRecording = async (sessionId) =>
  (await inStore([RECORDINGS], "readonly", (store) => store(RECORDINGS).get(sessionId), null)) ?? null;

// { blob, mimeType, seconds }, or null when this browser has no video for the session. The chunks stay
// on disk: a Blob of Blobs isn't read into memory.
export async function getVideo(sessionId) {
  const row = await getRecording(sessionId);
  if (!row) return null;
  const chunks = await inStore([CHUNKS], "readonly", (store) => store(CHUNKS).getAll(keysOf(sessionId)), []);
  if (!chunks.length) return null;
  const blob = new Blob(chunks.map((chunk) => chunk.blob), { type: row.mimeType });
  return { blob, mimeType: row.mimeType, seconds: row.seconds };
}

export const deleteVideo = (sessionId) => inStore([RECORDINGS, CHUNKS], "readwrite", (store) => {
  store(RECORDINGS).delete(sessionId);
  store(CHUNKS).delete(keysOf(sessionId));
});

export async function listRecordings(userId) {
  const rows = await inStore([RECORDINGS], "readonly", (store) => store(RECORDINGS).getAll(), []);
  return rows.filter((row) => row.userId === userId);
}

export const addPending = (sessionId, samples) => inStore([PENDING], "readwrite", (store) => {
  samples.forEach((sample) => store(PENDING).put({ ...sample, sessionId }));
});

// The session's samples the server hasn't confirmed, oldest first.
export async function pendingFor(sessionId) {
  const rows = await inStore([PENDING], "readonly", (store) => store(PENDING).getAll(keysOf(sessionId)), []);
  return rows.map((row) => {
    const sample = { ...row };
    delete sample.sessionId;
    return sample;
  });
}

// Drops the samples up to `upToT`, the last one the server stored (null when it has none yet).
export async function dropPending(sessionId, upToT) {
  if (upToT === null) return;
  await inStore([PENDING], "readwrite", (store) => {
    store(PENDING).delete(IDBKeyRange.bound([sessionId, 0], [sessionId, upToT]));
  });
}

// An answer from navigator.storage, or `otherwise` where the browser doesn't have or refuses the question.
async function askStorage(question, otherwise) {
  try {
    return (await globalThis.navigator?.storage?.[question]?.()) ?? otherwise;
  } catch (error) {
    console.warn(`Browser storage: ${question} failed`, error);
    return otherwise;
  }
}

// { free, persisted }: bytes left for this site (null when unknown), and whether the browser promised not
// to clear it when the device runs low.
export async function storageRoom() {
  const [{ quota, usage }, persisted] = await Promise.all([askStorage("estimate", {}), askStorage("persisted", false)]);
  const free = Number.isFinite(quota) && Number.isFinite(usage) ? Math.max(0, quota - usage) : null;
  return { free, persisted };
}

// Asks the browser to keep what's stored here; answers whether it agreed.
export const askPersist = () => askStorage("persist", false);
