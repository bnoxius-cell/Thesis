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

// The lists to pick from.
//   sources  by kind key: { status: "loading" | "ready" | "failed", entries }; none until asked for
//   load     load(kind) fetches it, unless it is loading or loaded. Calling it again retries a failure
//   loadAll  every kind, for searching across them
//   refresh  fetches every kind again, showing what it already has until the answer arrives
export default function useAttachSources() {
  const [sources, setSources] = useState({});
  const asked = useRef(new Set()); // loading or loaded
  const pending = useRef(new Set()); // loading

  const request = useCallback(async (kind) => {
    if (pending.current.has(kind.key)) return;
    pending.current.add(kind.key);
    asked.current.add(kind.key);
    const put = (status, entries) =>
      setSources((prev) => ({ ...prev, [kind.key]: { status, entries: entries ?? prev[kind.key]?.entries ?? [] } }));
    setSources((prev) =>
      prev[kind.key]?.status === "ready" ? prev : { ...prev, [kind.key]: { status: "loading", entries: prev[kind.key]?.entries ?? [] } },
    );
    const res = await kind.load();
    pending.current.delete(kind.key);
    if (!res.data) {
      asked.current.delete(kind.key);
      put("failed");
      return;
    }
    put("ready", kind.items(res.data).map((item) => toEntry(kind, item)));
  }, []);

  const load = useCallback((kind) => !asked.current.has(kind.key) && request(kind), [request]);
  const loadAll = useCallback(() => ATTACH_KINDS.forEach(load), [load]);
  const refresh = useCallback(() => ATTACH_KINDS.forEach(request), [request]);

  return { sources, load, loadAll, refresh };
}
