import { useEffect, useState } from "react";
import { searchEntries } from "@/app/shell/searchIndex";
import useAttachSources, { kindStates } from "./useAttachSources";
import { ATTACH_KINDS } from "./attachKinds";

const MAX_SUGGESTIONS = 8;

// What the "#" list offers for a token, and which row is highlighted. `token` is null while it is closed.
export default function useHashSuggestions(token) {
  const { sources, refresh } = useAttachSources();
  const [highlight, setHighlight] = useState({ query: "", index: 0, pointed: false });
  const open = token !== null;

  // Every opening picks up what was added since the last one, and retries what failed.
  useEffect(() => {
    if (open) refresh();
  }, [open, refresh]);

  const query = token?.query ?? "";
  const all = open ? ATTACH_KINDS.flatMap((kind) => sources[kind.key]?.entries ?? []) : [];
  // A bare "#" shows the first few.
  const entries = query ? searchEntries(all, query, MAX_SUGGESTIONS) : all.slice(0, MAX_SUGGESTIONS);
  // A new query starts again at the top.
  const active = highlight.query === query ? Math.min(highlight.index, Math.max(entries.length - 1, 0)) : 0;

  // `pointed` marks a highlight set by the mouse, which the list must not scroll to.
  const move = (step) => setHighlight({ query, index: (active + step + entries.length) % entries.length, pointed: false });
  const point = (index) => index !== active && setHighlight({ query, index, pointed: true });

  return { ...kindStates(sources), entries, active, pointed: highlight.pointed, move, point, retry: refresh };
}
