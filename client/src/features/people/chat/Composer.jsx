import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Plus, Send } from "lucide-react";
import { IconButton } from "@/shared/ui";
import useMediaQuery from "@/shared/hooks/useMediaQuery";
import { SHARE_KINDS } from "@/features/share";
import AttachPicker from "./attach/AttachPicker";
import HashSuggestions, { optionId } from "./attach/HashSuggestions";
import StagedItem from "./attach/StagedItem";
import { removeHashToken } from "./attach/hashToken";
import useHashQuery from "./attach/useHashQuery";
import useHashSuggestions from "./attach/useHashSuggestions";

const MAX_LENGTH = 1000; // what the server accepts

// The + button, the message box and the send button. Enter sends, Shift+Enter starts a new line, and the
// box grows with the text. What is picked with + waits above the box and goes out as a card before the
// text. Typing "#" and a word suggests items to pick the same way. The text clears at once; if a send fails it goes back into the box, and a card that didn't go out
// stays staged.
export default function Composer({ label, placeholder, onSend, onSendCard }) {
  const [draft, setDraft] = useState("");
  const [staged, setStaged] = useState(null); // { kind, item }
  const [sendingCard, setSendingCard] = useState(false);
  const [picker, setPicker] = useState(null); // { anchor, keyboard } while it is open
  const phone = useMediaQuery("(max-width: 719.98px)");
  const box = useRef(null);
  const picked = useRef(false);
  const caretAfterPick = useRef(null);
  const hash = useHashQuery(draft);
  const suggestions = useHashSuggestions(hash.token);
  const listId = useId();
  const highlighted = hash.token ? suggestions.entries[suggestions.active] : undefined;

  useLayoutEffect(() => {
    const el = box.current;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`; // scrollHeight leaves out the 1px borders
    if (caretAfterPick.current === null) return;
    el.setSelectionRange(caretAfterPick.current, caretAfterPick.current);
    caretAfterPick.current = null;
  }, [draft]);

  // After a pick the next Enter should send, not reopen the picker, so the box takes focus. Not on phones,
  // where that would raise the keyboard. An effect, because closing the picker first puts focus back on +.
  useEffect(() => {
    if (picker || !picked.current) return;
    picked.current = false;
    box.current.focus({ preventScroll: true });
  }, [picker]);

  const pick = (next) => {
    setStaged(next);
    picked.current = !phone;
  };

  // The "#word" leaves the text and its item waits above the box.
  const pickSuggestion = (entry) => {
    const rest = removeHashToken(draft, hash.token);
    caretAfterPick.current = rest.caret;
    setDraft(rest.text);
    setStaged({ kind: entry.kind, item: entry.item });
    hash.leave(); // the caret is tracked again once it has moved
  };

  const submit = async () => {
    const text = draft.trim();
    const card = staged;
    if (sendingCard || (!text && !card)) return;
    setDraft("");
    let ok = true;
    if (card) {
      setSendingCard(true);
      ({ ok } = await onSendCard(SHARE_KINDS[card.kind].body(card.item)));
      setSendingCard(false);
      if (ok) setStaged((now) => (now === card ? null : now));
    }
    if (ok && text) ({ ok } = await onSend(text));
    if (!ok && text) setDraft((now) => (now ? `${text}\n${now}` : text));
  };

  // A click from Enter or Space has detail 0. The button takes focus so closing the picker returns there
  // (Safari doesn't focus a clicked button by itself).
  const openPicker = (event) => {
    event.currentTarget.focus({ preventScroll: true });
    setPicker({ anchor: event.currentTarget.getBoundingClientRect(), keyboard: event.detail === 0 });
  };

  const removeStaged = (event) => {
    setStaged(null);
    if (event.detail === 0) box.current.focus(); // the remove button goes; a pointer never left the box
  };

  // The keys the open "#" list takes over from the box.
  const onListKey = (event) => {
    if (!hash.token) return false;
    if (event.key === "Escape") hash.dismiss();
    else if (!highlighted) return false;
    else if (event.key === "ArrowDown") suggestions.move(1);
    else if (event.key === "ArrowUp") suggestions.move(-1);
    else if (event.key === "Enter" && !event.shiftKey) pickSuggestion(highlighted);
    else return false;
    event.preventDefault();
    return true;
  };

  const onKeyDown = (event) => {
    if (event.nativeEvent.isComposing || onListKey(event)) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <form
      className="people-composer"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {staged && <StagedItem kind={staged.kind} item={staged.item} disabled={sendingCard} onRemove={removeStaged} />}
      <IconButton
        label="Share something"
        icon={Plus}
        className="people-composer__add"
        aria-haspopup="dialog"
        aria-expanded={Boolean(picker)}
        onClick={openPicker}
      />
      <textarea
        ref={box}
        className="people-composer__box"
        rows={1}
        maxLength={MAX_LENGTH}
        value={draft}
        placeholder={placeholder}
        aria-label={label}
        enterKeyHint="send"
        aria-autocomplete="list"
        aria-controls={hash.token ? listId : undefined}
        aria-activedescendant={highlighted && optionId(listId, highlighted)}
        onChange={(event) => {
          setDraft(event.target.value);
          hash.track(event.target);
        }}
        onSelect={(event) => hash.track(event.target)}
        onFocus={(event) => hash.track(event.target)}
        onBlur={hash.leave}
        onKeyDown={onKeyDown}
      />
      {hash.token && (
        <HashSuggestions listId={listId} query={hash.token.query} suggestions={suggestions} onPick={pickSuggestion} />
      )}
      {/* Keeps focus in the box when the button is pressed, so the phone keyboard stays up. */}
      <button
        type="submit"
        className="people-composer__send"
        aria-label="Send message"
        disabled={sendingCard || (!draft.trim() && !staged)}
        onMouseDown={(event) => event.preventDefault()}
      >
        <Send size={20} aria-hidden="true" />
      </button>
      {picker && (
        <AttachPicker
          phone={phone}
          anchor={picker.anchor}
          keyboard={picker.keyboard}
          onPick={pick}
          onClose={() => setPicker(null)}
        />
      )}
    </form>
  );
}
