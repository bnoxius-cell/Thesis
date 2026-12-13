// The "#word" being typed in the message box. Pure text work (a server test imports this file).

// The token the caret sits in, or null. The "#" has to start the text or follow a space, so "C#" and a "#"
// inside a word never count.
//   start, end  where the token begins and ends in the text
//   query       what follows the "#"
export function findHashToken(text, caret) {
  const typed = /(?:^|\s)#([^\s#]*)$/.exec(text.slice(0, caret));
  if (!typed) return null;
  const start = caret - typed[1].length - 1;
  const end = caret + /^[^\s#]*/.exec(text.slice(caret))[0].length;
  return { start, end, query: text.slice(start + 1, end) };
}

// The text without the token, and where the caret goes. A space on both sides becomes one.
export function removeHashToken(text, { start, end }) {
  const before = text.slice(0, start);
  let after = text.slice(end);
  if (after.startsWith(" ") && (before === "" || /\s$/.test(before))) after = after.slice(1);
  return { text: before + after, caret: start };
}
