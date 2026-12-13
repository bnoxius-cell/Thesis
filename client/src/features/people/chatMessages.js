// Pure helpers for the chat's list of messages. A message is the server's message, plus these
// client-only flags: `clientId` (a stable React key from the moment it was typed), `pending` (still
// being sent) and `fresh` (arrived after the chat opened, so it eases in).

export const messageKey = (m) => m.clientId ?? m._id;

// ObjectIds sort by creation time, so ordering by id keeps the chat in order.
const byId = (a, b) => (a._id < b._id ? -1 : a._id > b._id ? 1 : 0);

const tombstone = (m, change) => ({
  _id: m._id,
  clientId: m.clientId,
  type: "deleted",
  sender: m.sender,
  createdAt: m.createdAt,
  deleted: true,
  deletedByAdmin: change.deletedByAdmin,
});

// Folds one poll answer into the messages on screen. Messages already shown are skipped (answers
// can overlap), and `changes` turn a message someone removed into its tombstone, or copy a card's
// `live` state (its added count) onto it. Reactions in `changes` are ignored: no frame draws them yet.
export function mergeIncoming(prev, { messages = [], changes = [] }, { fresh }) {
  const known = new Set(prev.map((m) => m._id));
  const added = messages.filter((m) => !known.has(m._id)).map((m) => (fresh ? { ...m, fresh: true } : m));
  let next = added.length ? [...prev, ...added].sort(byId) : prev;

  const removed = new Map(changes.filter((c) => c.deleted).map((c) => [c._id, c]));
  if (removed.size) {
    next = next.map((m) => (removed.has(m._id) && !m.deleted ? tombstone(m, removed.get(m._id)) : m));
  }

  const live = new Map(changes.filter((c) => c.live).map((c) => [c._id, c.live]));
  if (live.size) {
    next = next.map((m) => (live.has(m._id) && !m.deleted ? { ...m, ...live.get(m._id) } : m));
  }
  return next;
}

// Folds a poll answer into a list that only follows messages it already holds (the Shared tab): a
// message the poll delivers whole replaces the held copy, `changes` apply as in the chat, and nothing
// is added.
export function mergeHeld(prev, { messages = [], changes = [] }) {
  const latest = new Map(messages.map((m) => [m._id, m]));
  return mergeIncoming(prev.map((m) => latest.get(m._id) ?? m), { changes }, { fresh: false });
}

// Puts the server's copy of a message we just sent into the list, keeping the key it had while
// pending so the row doesn't remount. A poll may have delivered it first; then that copy gets the key.
export function mergeSent(prev, sent, clientId) {
  if (prev.some((m) => m._id === sent._id)) {
    return prev.map((m) => (m._id === sent._id ? { ...m, clientId } : m));
  }
  return [...prev, { ...sent, clientId, fresh: true }].sort(byId);
}
