import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { fetchShared } from "@/shared/api/groups";
import useLoaded from "@/shared/hooks/useLoaded";
import { mergeHeld } from "../chatMessages";

// The cards posted in one group for one filter, newest first. Mount it with a `key` of the filter, so a
// new filter starts clean and a late answer for the old one is dropped. `onPoll` is the chat's: its
// answers keep the loaded cards' counts current and turn deleted ones into tombstones.
//   status, data ({ messages, hasMore }), error, reload   as in useLoaded
//   loadMore    adds the next, older page
//   markAdded   markAdded(messageId) flags a card as added to the student's own data
export default function useGroupShared(groupId, kind, onPoll) {
  const load = useCallback(() => fetchShared(groupId, { kind }), [groupId, kind]);
  const { status, data, error, reload, update } = useLoaded(load);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(
    () => onPoll((answer) => update((prev) => ({ ...prev, messages: mergeHeld(prev.messages, answer) }))),
    [onPoll, update],
  );

  const oldestId = data?.messages.at(-1)?._id;
  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    const res = await fetchShared(groupId, { kind, before: oldestId });
    setLoadingMore(false);
    if (!res.data) {
      toast.error(res.error);
      return;
    }
    update((prev) => ({ messages: [...prev.messages, ...res.data.messages], hasMore: res.data.hasMore }));
  }, [groupId, kind, oldestId, update]);

  const markAdded = useCallback((messageId) => {
    update((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => (m._id === messageId ? { ...m, addedByMe: true } : m)),
    }));
  }, [update]);

  return { status, data, error, reload, loadMore, loadingMore, markAdded };
}
