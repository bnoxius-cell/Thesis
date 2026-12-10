import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";

// The behaviour of an admin page card that gives access by email (admins, faculty): the list with a retry,
// add and remove, each behind a confirm. A refused change keeps the dialog open with the server's message.
//   fetchList, add, remove   API calls (stable module functions); each answers the list under `listKey`
//   addedMessage, removedMessage   the toasts after a change
export default function useRoleList({ fetchList, add, remove, listKey, addedMessage, removedMessage }) {
  const [people, setPeople] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(null); // { action: "add" | "remove", email, name? }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const emailRef = useRef(null);

  useEffect(() => {
    let live = true;
    fetchList().then(({ data }) => {
      if (!live) return;
      if (data) setPeople(data[listKey]);
      setLoadFailed(!data);
    });
    return () => {
      live = false;
    };
  }, [fetchList, listKey, attempt]);

  const retry = () => {
    setLoadFailed(false);
    setAttempt((n) => n + 1);
  };

  const closeDialog = () => {
    setPending(null);
    setError("");
  };

  const confirm = async () => {
    const adding = pending.action === "add";
    setBusy(true);
    setError("");
    const { data, error: failure } = await (adding ? add(pending.email) : remove(pending.email));
    setBusy(false);
    if (failure) return setError(failure);
    setPeople(data[listKey]);
    if (adding) setEmail("");
    toast.success(adding ? addedMessage : removedMessage);
    closeDialog();
    emailRef.current?.focus();
  };

  const submit = (event) => {
    event.preventDefault();
    const trimmed = email.trim();
    if (trimmed) setPending({ action: "add", email: trimmed });
  };

  const askRemove = (person) => setPending({ action: "remove", email: person.email, name: person.name });

  return { people, loadFailed, retry, email, setEmail, emailRef, pending, askRemove, submit, confirm, closeDialog, busy, error };
}
