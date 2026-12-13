import { useState } from "react";
import { findHashToken } from "./hashToken";

// Which "#word" is active in the message box, if any.
//   token    from findHashToken, or null: no token at the caret, the box isn't focused, or Esc closed it
//   track    track(element) on every change, caret move and focus
//   leave    the box lost focus
//   dismiss  keeps this token closed until the caret leaves it
export default function useHashQuery(text) {
  const [caret, setCaret] = useState(null); // null while there is no single caret in the box
  const [dismissed, setDismissed] = useState(null); // where the closed token starts

  const found = caret === null ? null : findHashToken(text, caret);

  const track = (element) => {
    const { value, selectionStart, selectionEnd } = element;
    const next = selectionStart === selectionEnd ? selectionStart : null;
    setCaret(next);
    if (next !== null && findHashToken(value, next)?.start !== dismissed) setDismissed(null);
  };

  return {
    token: found && found.start !== dismissed ? found : null,
    track,
    leave: () => setCaret(null),
    dismiss: () => found && setDismissed(found.start),
  };
}
