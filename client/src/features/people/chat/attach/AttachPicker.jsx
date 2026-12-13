import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, Search } from "lucide-react";
import { IconButton, Modal, ModalShell } from "@/shared/ui";
import { searchEntries } from "@/app/shell/searchIndex";
import { SHARE_KINDS } from "@/features/share";
import { ATTACH_KINDS } from "./attachKinds";
import useAttachSources from "./useAttachSources";
import { AttachEmpty, AttachError, AttachItems, AttachSkeleton } from "./AttachResults";
import "./attach.css";

const TITLE = "Share something";
const WIDTH = 320;
const GAP = 8; // between the popover and the + button, and the screen's edge

// Above the + button, so it grows upward as its content changes.
const placeAbove = (anchor) => ({
  left: Math.max(GAP, Math.min(anchor.left, window.innerWidth - WIDTH - GAP)),
  bottom: window.innerHeight - anchor.top + GAP,
  maxHeight: `min(650px, 100dvh - 160px, ${anchor.top - 2 * GAP}px)`,
});

// The + picker (Figma F49-1): the kinds, then one kind's items; typing in the first search box looks
// through every kind. A popover above the button, or a bottom sheet on a phone.
//   anchor    the + button's rect
//   keyboard  opened with a key, so it doesn't animate
//   onPick    onPick({ kind, item }), then the picker closes itself
export default function AttachPicker({ phone, anchor, keyboard, onPick, onClose }) {
  const [kind, setKind] = useState(null);
  const [query, setQuery] = useState("");
  const [closing, setClosing] = useState(false);
  const { sources, load, loadAll } = useAttachSources();
  const root = useRef(null);
  const search = useRef(null);
  const back = useRef(null);
  const shownKind = useRef(kind);

  // The row or button that changed the level is gone, so move focus. A phone keeps its keyboard down.
  useEffect(() => {
    if (shownKind.current === kind) return;
    shownKind.current = kind;
    if (!phone) search.current.focus();
    else if (kind) back.current.focus();
    else root.current.focus();
  }, [kind, phone]);

  // A popover pinned to the button would drift when the window changes size.
  useEffect(() => {
    if (phone) return undefined;
    window.addEventListener("resize", onClose);
    return () => window.removeEventListener("resize", onClose);
  }, [phone, onClose]);

  // The popover fades out first. A sheet, or a popover that didn't animate in, just goes.
  const close = () => {
    if (phone || keyboard) onClose();
    else setClosing(true);
  };

  const openKind = (next) => {
    setQuery("");
    setKind(next);
    if (next) load(next);
  };

  const type = (value) => {
    if (!kind && !query && value) loadAll();
    setQuery(value);
  };

  const pick = (entry) => {
    onPick({ kind: entry.kind, item: entry.item });
    close();
  };

  const searching = query.trim() !== "";
  const searchLabel = kind ? `Search ${kind.noun}` : "Search everything";
  const body = (
    <div ref={root} className="attach-picker" tabIndex={-1}>
      {kind && (
        <div className="attach-head">
          <IconButton ref={back} plain label="Back" icon={ArrowLeft} onClick={() => openKind(null)} />
          <h3 className="attach-head__title">{kind.label}</h3>
        </div>
      )}
      <div className="attach-search">
        <Search size={18} aria-hidden="true" />
        <input
          ref={search}
          type="search"
          className="attach-search__input"
          value={query}
          placeholder={searchLabel}
          aria-label={searchLabel}
          autoComplete="off"
          enterKeyHint="search"
          onChange={(event) => type(event.target.value)}
          // Inside the composer's form: Enter must not send the message.
          onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
        />
      </div>
      <div className="attach-list">
        {kind && <KindItems kind={kind} source={sources[kind.key]} query={query} onRetry={() => load(kind)} onPick={pick} />}
        {!kind && searching && <FoundItems sources={sources} query={query} onRetry={loadAll} onPick={pick} />}
        {!kind && !searching && <KindRows onOpen={openKind} />}
      </div>
    </div>
  );

  if (phone) {
    return (
      <Modal
        sheet
        title={kind || searching ? undefined : TITLE}
        aria-label={TITLE}
        className="attach-sheet"
        initialFocusRef={root}
        onClose={close}
      >
        {body}
      </Modal>
    );
  }

  return (
    <ModalShell
      aria-label={TITLE}
      overlayClassName="attach-overlay"
      className="attach-popover"
      style={placeAbove(anchor)}
      data-keyboard={keyboard || undefined}
      data-closing={closing || undefined}
      onAnimationEnd={(event) => closing && event.target === event.currentTarget && onClose()}
      onClose={close}
    >
      {body}
    </ModalShell>
  );
}

function KindRows({ onOpen }) {
  return ATTACH_KINDS.map((kind) => {
    const Icon = SHARE_KINDS[kind.key].icon;
    return (
      <button key={kind.key} type="button" className="attach-row attach-row--kind" onClick={() => onOpen(kind)}>
        <Icon size={20} className="attach-row__icon" aria-hidden="true" />
        <span className="attach-row__label">{kind.label}</span>
        <ChevronRight size={16} className="attach-row__chevron" aria-hidden="true" />
      </button>
    );
  });
}

// One kind's items.
function KindItems({ kind, source, query, onRetry, onPick }) {
  if (!source || source.status === "loading") return <AttachSkeleton label={`Loading your ${kind.noun}`} />;
  if (source.status === "failed") return <AttachError message={`Couldn't load your ${kind.noun}.`} onRetry={onRetry} />;
  if (source.entries.length === 0) return <AttachEmpty>No {kind.noun} ready to share yet.</AttachEmpty>;
  const shown = query.trim() ? searchEntries(source.entries, query, Infinity) : source.entries;
  if (shown.length === 0) return <AttachEmpty>Nothing matches that search.</AttachEmpty>;
  return <AttachItems entries={shown} onPick={onPick} />;
}

// What matches across every kind, under its kind's name.
function FoundItems({ sources, query, onRetry, onPick }) {
  const groups = ATTACH_KINDS.map((kind) => ({
    kind,
    entries: searchEntries(sources[kind.key]?.entries ?? [], query, Infinity),
  })).filter((group) => group.entries.length > 0);
  const states = ATTACH_KINDS.map((kind) => sources[kind.key]?.status ?? "loading");
  const loading = states.includes("loading");
  const failed = states.includes("failed");

  return (
    <>
      {groups.map(({ kind, entries }) => (
        <section key={kind.key} className="attach-group" aria-label={kind.label}>
          <h3 className="attach-group__head">{kind.label}</h3>
          <AttachItems entries={entries} withIcon onPick={onPick} />
        </section>
      ))}
      {loading && groups.length === 0 && <AttachSkeleton label="Searching your items" />}
      {!loading && !failed && groups.length === 0 && <AttachEmpty>Nothing matches that search.</AttachEmpty>}
      {failed && <AttachError message="Couldn't load some of your items." onRetry={onRetry} />}
    </>
  );
}
