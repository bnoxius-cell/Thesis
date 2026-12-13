import { useEffect, useRef } from "react";
import { ATTACH_KINDS } from "./attachKinds";
import AttachList from "./AttachList";
import { AttachError, AttachSkeleton } from "./AttachResults";
import "./attach.css";

export const optionId = (listId, entry) => `${listId}-${entry.key}`;

const kindName = (key) => ATTACH_KINDS.find((kind) => kind.key === key).name;

// The "#" suggestions above the message box (Figma F49-2). Focus stays in the box, which drives the
// highlight with aria-activedescendant.
//   suggestions  from useHashSuggestions
export default function HashSuggestions({ listId, query, suggestions, onPick }) {
  const { entries, active, pointed, point, loading, failed, retry } = suggestions;
  const list = useRef(null);

  useEffect(() => {
    if (!pointed) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, pointed, query]);

  return (
    // Keeps focus in the message box, so the list stays open and the phone keyboard stays up.
    <div className="attach-suggest" onMouseDown={(event) => event.preventDefault()}>
      <div ref={list} id={listId} className="attach-suggest__list" role="listbox" aria-label="Items to share">
        <AttachList
          entries={entries}
          withIcon
          rowProps={(entry, index) => ({
            id: optionId(listId, entry),
            role: "option",
            "aria-selected": index === active,
            tabIndex: -1,
            // Not mouseenter: rows scrolling under a resting pointer must not take the highlight.
            onMouseMove: () => point(index),
          })}
          trailing={(entry) => <span className="attach-suggest__kind">{kindName(entry.kind)}</span>}
          onPick={onPick}
        />
      </div>
      {entries.length === 0 && loading && <AttachSkeleton label="Searching your items" />}
      {entries.length === 0 && !loading && !failed && (
        <p className="attach-suggest__none" role="status">Nothing matches "#{query}".</p>
      )}
      {failed && <AttachError message="Couldn't load some of your items." onRetry={retry} />}
    </div>
  );
}
