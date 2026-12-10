import { Button, ConfirmDialog } from "@/shared/ui";
import "@/shared/ui/field.css";
import { addFaculty, fetchFaculty, removeFaculty } from "@/shared/api/admin";
import { dayOf } from "@/shared/lib/dates";
import AdminCard from "./AdminCard";
import RoleListStatus from "./RoleListStatus";
import useRoleList from "./useRoleList";

function FacultyRow({ person, onRemove }) {
  const { name, email, grantedBy, grantedAt } = person;
  let note = null;
  if (grantedAt) note = `Granted ${dayOf(grantedAt)}${grantedBy ? ` by ${grantedBy.name}` : ""}`;

  return (
    <li className="admin-people__row">
      <div className="admin-people__who">
        <p className="admin-people__name">{name} · {email}</p>
        {note && <p className="admin-people__note">{note}</p>}
      </div>
      <Button variant="ghost" onClick={() => onRemove(person)} aria-label={`Remove faculty access for ${name}`}>
        Remove
      </Button>
    </li>
  );
}

// Who can use the faculty tools (Figma 44-AD-1 486:2557): one field to give access by email, then the list.
export default function FacultyCard() {
  const {
    people, loadFailed, retry, email, setEmail, emailRef, pending, askRemove, submit, confirm, closeDialog, busy, error,
  } = useRoleList({
    fetchList: fetchFaculty,
    add: addFaculty,
    remove: removeFaculty,
    listKey: "faculty",
    addedMessage: "Faculty access given.",
    removedMessage: "Faculty access removed.",
  });
  const removing = pending?.action === "remove";

  return (
    <AdminCard title="Faculty" subtitle="Faculty can create classes and scan students who agreed to it. Every view is logged.">
      <form className="admin-people__add admin-people__add--top" onSubmit={submit}>
        <input
          ref={emailRef}
          className="ui-field__control"
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-label="Verified account email"
          placeholder="Verified account email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Button type="submit" disabled={!email.trim()}>Give faculty access</Button>
      </form>

      <RoleListStatus loading={people === null} loadFailed={loadFailed} what="faculty" onRetry={retry} />
      {people?.length > 0 && (
        <ul className="admin-people admin-people--below">
          {people.map((person) => <FacultyRow key={person.email} person={person} onRemove={askRemove} />)}
        </ul>
      )}
      {people?.length === 0 && <p className="admin-people__status">No faculty yet.</p>}

      <ConfirmDialog
        open={Boolean(pending)}
        sheet
        tone={removing ? "danger" : "default"}
        title={removing ? `Remove faculty access for ${pending.name}?` : "Give faculty access?"}
        confirmLabel={removing ? "Remove access" : "Give access"}
        busy={busy}
        onConfirm={confirm}
        onCancel={closeDialog}
      >
        {removing
          ? `${pending.email} won't be able to use the faculty tools. Their classes stay hidden until access is given back.`
          : `${pending?.email}. They will be able to create classes and scan students who agreed to it.`}
        {error && <span className="admin-people__dialog-error" role="alert"> {error}</span>}
      </ConfirmDialog>
    </AdminCard>
  );
}
