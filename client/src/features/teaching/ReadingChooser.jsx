import { useId } from "react";
import { Link } from "react-router-dom";
import { Button, Modal } from "@/shared/ui";
import { gapEnd, gapNote, READING_OPTIONS } from "./copy";
import "./teaching.css";

// "New reading" (Figma 45-TC-8 488:988, phone 488:1826): class mood or class scan. One that is still
// inside its gap after the other is greyed out with the time it opens again.
export default function ReadingChooser({ row, onClose }) {
  const id = useId();
  return (
    <Modal
      sheet
      title="New reading"
      className="teach-chooser"
      onClose={onClose}
      actions={<Button variant="ghost" onClick={onClose}>Cancel</Button>}
    >
      {READING_OPTIONS.map(({ path, title, body, blockedBy, after }) => {
        const end = gapEnd(row[blockedBy]);
        const text = (
          <>
            <span className="teach-option__title">{title}</span>
            <span id={`${id}-${path}`} className="teach-option__body">{body}</span>
          </>
        );
        if (!end) {
          return (
            <Link key={path} to={`/teaching/${row.id}/${path}`} className="teach-option" aria-label={title} aria-describedby={`${id}-${path}`}>
              {text}
            </Link>
          );
        }
        return (
          <button key={path} type="button" className="teach-option" disabled>
            {text}
            <span className="teach-option__when">{gapNote(end, after)}</span>
          </button>
        );
      })}
    </Modal>
  );
}
