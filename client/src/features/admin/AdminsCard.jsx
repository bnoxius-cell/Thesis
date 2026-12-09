import { useEffect, useRef, useState } from "react";
import { UserPlus, UserMinus } from "lucide-react";
import { toast } from "react-toastify";
import { Button, Chip, ConfirmDialog, Field } from "@/shared/ui";
import { useAuth } from "@/pages/authentication/AuthContext";
import { addAdmin, fetchAdmins, removeAdmin } from "@/shared/api/admin";
import AdminCard from "./AdminCard";

const SEE_PAGE = "They will be able to see the admin page, which shows usage counts, not student details.";

const grantedOn = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function AdminRow({ admin, isYou, onRemove }) {
  const { source, grantedBy, grantedAt } = admin;
  let note = null;
  if (source === "granted" && grantedBy) note = `Added by ${grantedBy.name} on ${grantedOn(grantedAt)}`;
  else if (source === "granted") note = "Added in the app";

  return (
    <li className="admin-people__row">
      <div className="admin-people__who">
        <p className="admin-people__name">{admin.name}{isYou && " (you)"}</p>
        <p className="admin-people__email">{admin.email}</p>
        {note && <p className="admin-people__note">{note}</p>}
      </div>
      {source === "env" && <Chip tone="neutral">Set in the server settings</Chip>}
      {source === "granted" && !isYou && (
        <Button variant="secondary" size="sm" icon={UserMinus} onClick={() => onRemove(admin)} aria-label={`Remove admin access for ${admin.name}`}>
          Remove
        </Button>
      )}
    </li>
  );
}

// Who can open this page: the list, one field to add someone by email, and Remove on the ones added in the app.
// Both changes ask first. A refused change keeps the dialog open with the server's message.
export default function AdminsCard() {
  const { userData } = useAuth();
  const [admins, setAdmins] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(null); // { action: "add" | "remove", email, name? }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const emailRef = useRef(null);

  useEffect(() => {
    let live = true;
    fetchAdmins().then(({ data }) => {
      if (!live) return;
      if (data) setAdmins(data.admins);
      setLoadFailed(!data);
    });
    return () => {
      live = false;
    };
  }, [attempt]);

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
    const { data, error: failure } = await (adding ? addAdmin(pending.email) : removeAdmin(pending.email));
    setBusy(false);
    if (failure) return setError(failure);
    setAdmins(data.admins);
    if (adding) setEmail("");
    toast.success(adding ? "Admin added." : "Admin access removed.");
    closeDialog();
    emailRef.current?.focus();
  };

  const submit = (event) => {
    event.preventDefault();
    const trimmed = email.trim();
    if (trimmed) setPending({ action: "add", email: trimmed });
  };

  const removing = pending?.action === "remove";
  const myEmail = userData?.email?.toLowerCase();

  return (
    <AdminCard title="People who can see this page" subtitle="Admins see usage counts, not student details.">
      {admins === null && !loadFailed && <p className="admin-people__status" role="status">Loading...</p>}
      {loadFailed && (
        <div className="admin-people__status admin-people__status--error" role="alert">
          <p>Couldn't load the list of admins. Check your connection and try again.</p>
          <Button variant="secondary" size="sm" onClick={retry}>Try again</Button>
        </div>
      )}
      {admins && (
        <ul className="admin-people">
          {admins.map((admin) => (
            <AdminRow
              key={admin.email}
              admin={admin}
              isYou={admin.email.toLowerCase() === myEmail}
              onRemove={(target) => setPending({ action: "remove", email: target.email, name: target.name })}
            />
          ))}
        </ul>
      )}

      <form className="admin-people__add" onSubmit={submit}>
        <Field
          ref={emailRef}
          label="Add an admin by email"
          hint="They need a verified StressCare account."
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Button type="submit" icon={UserPlus} disabled={!email.trim()}>Add admin</Button>
      </form>

      <ConfirmDialog
        open={Boolean(pending)}
        sheet
        tone={removing ? "danger" : "default"}
        title={removing ? `Remove admin access for ${pending.name}?` : "Add this admin?"}
        confirmLabel={removing ? "Remove access" : "Add admin"}
        busy={busy}
        onConfirm={confirm}
        onCancel={closeDialog}
      >
        {removing
          ? `${pending.email} will no longer be able to see the admin page.`
          : `${pending?.email}. ${SEE_PAGE}`}
        {error && <span className="admin-people__dialog-error" role="alert"> {error}</span>}
      </ConfirmDialog>
    </AdminCard>
  );
}
