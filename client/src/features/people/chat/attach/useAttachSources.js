import { useCallback, useRef, useState } from "react";
import { SHARE_KINDS } from "@/features/share";
import { ATTACH_KINDS } from "./attachKinds";

// A picker row, in the shape searchEntries reads (label, sub).
const toEntry = (kind, item) => {
  const id = item._id ?? item.id;
  return { key: `${kind.key}-${id}`, kind: kind.key, item, label: SHARE_KINDS[kind.key].title(item), sub: kind.detail(item) };
};

// Whether any kind is still on its way, or didn't arrive. One not asked for yet counts as loading.
export function kindStates(sources) {
  const states = ATTACH_KINDS.map((kind) => sources[kind.key]?.status ?? "loading");
  return { loading: states.includes("loading"), failed: states.includes("failed") };
}

// The picker's lists, each fetched the first time it is shown.
//   sources  by kind key: { status: "loading" | "ready" | "failed", entries }; none until asked for
//   load     load(kind) fetches it, unless it is loading or loaded. Calling it again retries a failure
//   loadAll  every kind, for searching across them
export default function useAttachSources() {
  const [sources, setSources] = useState({});
  const asked = useRef(new Set());

  const load = useCallback(async (kind) => {
    if (asked.current.has(kind.key)) return;
    asked.current.add(kind.key);
    const put = (source) => setSources((prev) => ({ ...prev, [kind.key]: source }));
    put({ status: "loading", entries: [] });
    const res = await kind.load();
    if (!res.data) {
      asked.current.delete(kind.key);
      put({ status: "failed", entries: [] });
      return;
    }
    put({ status: "ready", entries: kind.items(res.data).map((item) => toEntry(kind, item)) });
  }, []);

  const loadAll = useCallback(() => ATTACH_KINDS.forEach(load), [load]);

  return { sources, load, loadAll };
}
