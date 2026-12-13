import { useState } from "react";
import { findHashToken } from "./hashToken";

// Which "#word" is active in the message box, if any.
//   token    from findHashToken, or null: no token at the caret, the box isn't focused, or Esc closed it
//   track    track(element) on every change, caret move and focus
//   leave    the box lost focus
//   dismiss  keeps this token closed until the caret leaves it, or its "#" is removed or selected over
export default function useHashQuery(text) {
  const [caret, setCaret] = useState(null); // null while there is no single caret in the box
  const [dismissed, setDismissed] = useState(null); // where the closed token starts

  // The box can be emptied without a track call, by sending.
  if (dismissed !== null && text[dismissed] !== "#") setDismissed(null);

  const found = caret === null ? null : findHashToken(text, caret);

  const track = (element) => {
    const { value, selectionStart, selectionEnd } = element;
    const next = selectionStart === selectionEnd ? selectionStart : null;
    setCaret(next);
    const left = next !== null && findHashToken(value, next)?.start !== dismissed;
    // A selection over the "#" can be typed over, and the new token would start in the same place.
    const selectedOver = next === null && selectionStart <= dismissed && dismissed < selectionEnd;
    if (left || selectedOver) setDismissed(null);
  };

  return {
    token: found && found.start !== dismissed ? found : null,
    track,
    leave: () => setCaret(null),
    dismiss: () => found && setDismissed(found.start),
  };
}
