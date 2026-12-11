import { useState } from "react";
import { Button, Field, Modal } from "@/shared/ui";
import { createClass, updateClass } from "@/shared/api/classes";
import { LIMITS } from "./copy";

const MODES = {
  create: {
    title: "New class",
    subtitle: "Students join it themselves with its code.",
    submit: "Create class",
    saving: "Creating",
    send: (initial, fields) => createClass(fields),
  },
  edit: {
    title: "Edit class",
    submit: "Save",
    saving: "Saving",
    send: (initial, fields) => updateClass(initial.id, changedFrom(initial, fields)),
  },
};

// Only what differs from `initial`, so an emptied section is sent as "".
const changedFrom = (initial, fields) =>
  Object.fromEntries(Object.entries(fields).filter(([key, value]) => value !== initial[key]));

// A class's name and optional section: a new one, or an edit of `initial` (Figma 45-TC-6 488:705).
// `onSaved` gets the class as the server has it.
export default function ClassDialog({ mode, initial = { name: "", section: "" }, onClose, onSaved }) {
  const { title, subtitle, submit: submitLabel, saving: savingLabel, send } = MODES[mode];
  const [name, setName] = useState(initial.name);
  const [section, setSection] = useState(initial.section);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const fields = { name: name.trim(), section: section.trim() };
  const dirty = Object.keys(changedFrom(initial, fields)).length > 0;

  const submit = async (event) => {
    event.preventDefault();
    if (!fields.name) return setMissing(true);
    // The server refuses an edit that changes nothing.
    if (!dirty) return onClose();
    setSaving(true);
    setError("");
    const { data, error: failure } = await send(initial, fields);
    setSaving(false);
    if (failure) return setError(failure);
    onSaved(data.class);
  };

  return (
    <Modal
      as="form"
      onSubmit={submit}
      noValidate
      sheet
      title={title}
      subtitle={subtitle}
      busy={saving}
      onClose={onClose}
      confirmClose={() => dirty}
      actions={(close) => (
        <>
          <Button variant="ghost" onClick={close} disabled={saving}>Cancel</Button>
          <Button type="submit" busy={saving}>{saving ? savingLabel : submitLabel}</Button>
        </>
      )}
    >
      <Field
        label="Class name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={missing && !fields.name ? "Enter a class name." : ""}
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
