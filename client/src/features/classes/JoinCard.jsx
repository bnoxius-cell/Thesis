import { useId, useState } from "react";
import { toast } from "react-toastify";
import { Button, Card, Field } from "@/shared/ui";
import { joinClass } from "@/shared/api/classes";
import { CODE_PLACEHOLDER } from "./copy";

// Students join a class themselves with its code; a teacher can't add them.
export default function JoinCard({ onJoined }) {
  const id = useId();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    if (!code.trim()) return setError("Enter the code from your teacher.");
    setBusy(true);
    setError("");
    const { data, error: failure } = await joinClass(code);
    setBusy(false);
    if (failure) return setError(failure);
    setCode("");
    toast.success(`You joined ${data.class.name}.`);
    onJoined();
  };

  return (
    <Card as="section" className="classroom-card" aria-labelledby={id}>
      <h2 id={id} className="classroom-title">Join a class</h2>
      <form className="classes-join" onSubmit={submit} noValidate>
        <Field
          label="Class code"
          hideLabel
          placeholder={CODE_PLACEHOLDER}
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setError("");
          }}
          error={error}
          maxLength={20}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
        />
        <Button type="submit" busy={busy}>{busy ? "Joining" : "Join"}</Button>
      </form>
    </Card>
  );
}
