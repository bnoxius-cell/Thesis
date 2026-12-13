import { X } from "lucide-react";
import { IconButton } from "@/shared/ui";
import { SHARE_KINDS } from "@/features/share";
import "./attach.css";

// The picked item waiting above the message box (Figma F49-1b).
export default function StagedItem({ kind, item, disabled, onRemove }) {
  const spec = SHARE_KINDS[kind];
  const Icon = spec.icon;
  return (
    <div className="attach-staged">
      <span className="attach-staged__tile"><Icon size={20} aria-hidden="true" /></span>
      <span className="attach-text">
        <span className="attach-text__title">{spec.title(item)}</span>
        <span className="attach-text__detail">{spec.line(item)}</span>
      </span>
      {/* Keeps focus in the message box, so the phone keyboard stays up. */}
      <IconButton
        plain
        label={`Remove ${spec.title(item)}`}
        icon={X}
        disabled={disabled}
        onClick={onRemove}
        onMouseDown={(event) => event.preventDefault()}
      />
    </div>
  );
}
