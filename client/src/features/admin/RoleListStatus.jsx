import { Button } from "@/shared/ui";

// The line shown while a role list loads, or when it couldn't (useRoleList). `what` names the list.
export default function RoleListStatus({ loading, loadFailed, what, onRetry }) {
  if (loadFailed) {
    return (
      <div className="admin-people__status admin-people__status--error" role="alert">
        <p>Couldn't load the list of {what}. Check your connection and try again.</p>
        <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>
      </div>
    );
  }
  return loading ? <p className="admin-people__status" role="status">Loading...</p> : null;
}
