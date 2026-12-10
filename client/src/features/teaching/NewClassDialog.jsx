import { useState } from "react";
import { Button, Field, Modal } from "@/shared/ui";
import { createClass } from "@/shared/api/classes";
import { LIMITS } from "./copy";

// New class: a name and an optional section. `onCreated` gets the new class, join code included.
export default function NewClassDialog({ onClose, onCreated }) {
  const [name, setName] = useState("");
  const [section, setSection] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!name.trim()) return setMissing(true);
    setSaving(true);
    setError("");
    const { data, error: failure } = await createClass({ name: name.trim(), section: section.trim() });
    setSaving(false);
    if (failure) return setError(failure);
    onCreated(data.class);
  };

  return (
    <Modal
      as="form"
      onSubmit={submit}
      noValidate
      sheet
      title="New class"
      subtitle="Students join it themselves with its code."
      busy={saving}
      onClose={onClose}
      confirmClose={() => Boolean(name.trim() || section.trim())}
      actions={(close) => (
        <>
          <Button variant="ghost" onClick={close} disabled={saving}>Cancel</Button>
          <Button type="submit" busy={saving}>{saving ? "Creating" : "Create class"}</Button>
        </>
      )}
    >
      <Field
        label="Class name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={missing && !name.trim() ? "Enter a class name." : ""}
        placeholder="e.g. Systems Integration"
        maxLength={LIMITS.className}
        autoComplete="off"
        required
      />
      <Field
        label="Section (optional)"
        value={section}
        onChange={(event) => setSection(event.target.value)}
        placeholder="e.g. BSIT 4A"
        maxLength={LIMITS.section}
        autoComplete="off"
      />
      {error && <p className="classroom-dialog-error" role="alert">{error}</p>}
    </Modal>
  );
}
