import { useEffect, useState } from "react";
import { searchEntries } from "@/app/shell/searchIndex";
import useAttachSources, { kindStates } from "./useAttachSources";
import { ATTACH_KINDS } from "./attachKinds";

const MAX_SUGGESTIONS = 8;

// What the "#" list offers for a token, and which row is highlighted. `token` is null while it is closed.
export default function useHashSuggestions(token) {
  const { sources, loadAll } = useAttachSources();
  const [highlight, setHighlight] = useState({ query: "", index: 0 });
  const open = token !== null;

  // Also retries what failed, the next time the list opens.
  useEffect(() => {
    if (open) loadAll();
  }, [open, loadAll]);

  const query = token?.query ?? "";
  const all = open ? ATTACH_KINDS.flatMap((kind) => sources[kind.key]?.entries ?? []) : [];
  // A bare "#" shows the first few.
  const entries = query ? searchEntries(all, query, MAX_SUGGESTIONS) : all.slice(0, MAX_SUGGESTIONS);
  // A new query starts again at the top.
  const active = highlight.query === query ? Math.min(highlight.index, Math.max(entries.length - 1, 0)) : 0;

  const move = (step) => setHighlight({ query, index: (active + step + entries.length) % entries.length });

  return { ...kindStates(sources), entries, active, move, retry: loadAll };
}
