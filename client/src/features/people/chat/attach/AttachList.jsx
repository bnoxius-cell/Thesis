import { SHARE_KINDS } from "@/features/share";

// Items to pick from, for the + picker and the "#" list. `withIcon` marks each row's kind when the rows come
// from different ones. `rowProps(entry, index)` adds to a row, and `trailing(entry)` ends it.
export default function AttachList({ entries, withIcon = false, rowProps, trailing, onPick }) {
  return entries.map((entry, index) => {
    const Icon = SHARE_KINDS[entry.kind].icon;
    return (
      <button
        key={entry.key}
        type="button"
        className="attach-row attach-row--item"
        onClick={() => onPick(entry)}
        {...rowProps?.(entry, index)}
      >
        {withIcon && <Icon size={20} className="attach-row__icon" aria-hidden="true" />}
        <span className="attach-text">
          <span className="attach-text__title">{entry.label}</span>
          {entry.sub && <span className="attach-text__detail">{entry.sub}</span>}
        </span>
        {trailing?.(entry)}
      </button>
    );
  });
}
