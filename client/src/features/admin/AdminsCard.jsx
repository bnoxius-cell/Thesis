import { UserPlus, UserMinus } from "lucide-react";
import { Button, Chip, ConfirmDialog, Field } from "@/shared/ui";
import { useAuth } from "@/pages/authentication/AuthContext";
import { addAdmin, fetchAdmins, removeAdmin } from "@/shared/api/admin";
import AdminCard from "./AdminCard";
import RoleListStatus from "./RoleListStatus";
import useRoleList from "./useRoleList";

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
  const {
    people: admins, loadFailed, retry, email, setEmail, emailRef, pending, askRemove, submit, confirm, closeDialog, busy, error,
  } = useRoleList({
    fetchList: fetchAdmins,
    add: addAdmin,
    remove: removeAdmin,
    listKey: "admins",
    addedMessage: "Admin added.",
    removedMessage: "Admin access removed.",
  });

  const removing = pending?.action === "remove";
  const myEmail = userData?.email?.toLowerCase();

  return (
    <AdminCard title="People who can see this page" subtitle="Admins see usage counts, not student details.">
      <RoleListStatus loading={admins === null} loadFailed={loadFailed} what="admins" onRetry={retry} />
      {admins && (
        <ul className="admin-people">
          {admins.map((admin) => (
            <AdminRow key={admin.email} admin={admin} isYou={admin.email.toLowerCase() === myEmail} onRemove={askRemove} />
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
