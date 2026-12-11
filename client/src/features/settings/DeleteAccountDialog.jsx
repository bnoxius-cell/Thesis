import { useState } from "react";
import { toast } from "react-toastify";
import { GoogleLogin } from "@react-oauth/google";
import { Button, Chip, Field, Modal } from "@/shared/ui";
import { deleteAccount } from "@/shared/api/user";
import { useAuth } from "@/pages/authentication/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { deleteLocalSessions } from "@/features/teaching/session/sessionCleanup";

// Delete account (Figma 291:2956, phone sheet 298:19359). An account with its own password confirms with it;
// a Google-only account confirms with Google in the same spot, then shows "Confirmed with Google". The server
// checks the proof and deletes everything; on success this tab forgets the session and the signed-out
// routing takes over, so the dialog never closes itself after that.
export default function DeleteAccountDialog({ onClose }) {
  const { userData, endSession } = useAuth();
  const { theme } = useTheme();
  const usesPassword = Boolean(userData.hasPassword);
  const [password, setPassword] = useState("");
  const [googleCredential, setGoogleCredential] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const ready = usesPassword ? password.length > 0 : Boolean(googleCredential);

  const submit = async (event) => {
    event.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setErrors({});
    const { error, code, status } = await deleteAccount(usesPassword ? { password } : { googleCredential });
    if (!error) {
      // Class session videos in this browser go with the account; nothing could sweep them afterwards.
      await deleteLocalSessions(userData._id)
        .catch((cleanupError) => console.warn("Class sessions: this device's videos weren't deleted", cleanupError));
      toast.success("Your account was deleted.");
      endSession();
      return;
    }
    setBusy(false);
    if (status === 404) {
      // Already gone (deleted from another tab): the server cleared the cookie, so sign this tab out too.
      toast.error(error);
      endSession();
      return;
    }
    if (code === "wrong_password") return setErrors({ password: error });
    if (!usesPassword) setGoogleCredential(null); // a used or refused credential can't be sent again
    setErrors({ form: error });
  };

  return (
    <Modal
      as="form"
      onSubmit={submit}
      noValidate
      className="account-dialog"
      title="Delete your account?"
      subtitle="This removes your account, your tasks, schedules and reviewers. You can't undo it."
      sheet
      busy={busy}
      onClose={onClose}
      confirmClose={() => false}
      actions={(close) => (
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="danger" disabled={!ready} busy={busy}>
            {busy ? "Deleting" : "Delete my account"}
          </Button>
        </>
      )}
    >
      {usesPassword ? (
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          error={errors.password}
          hint="Google accounts confirm with Google instead."
          disabled={busy}
          onChange={(event) => {
            setPassword(event.target.value);
            setErrors({});
          }}
        />
      ) : (
        <div className="account-google">
          <p className="ui-field__label">Confirm it's you</p>
          <div className="account-google__slot">
            {googleCredential ? (
              <Chip tone="good">Confirmed with Google</Chip>
            ) : (
              <GoogleLogin
                onSuccess={({ credential }) => {
                  setErrors({});
                  if (credential) setGoogleCredential(credential);
                  else setErrors({ form: "Google couldn't confirm it's you. Try again." });
                }}
                onError={() => setErrors({ form: "Google couldn't confirm it's you. Try again." })}
                text="continue_with"
                shape="rectangular"
                theme={theme === "dark" ? "filled_black" : "outline"}
              />
            )}
          </div>
          <p className="ui-field__hint">Confirm with Google, then delete.</p>
        </div>
      )}
      <p className="account-dialog__text account-dialog__text--note">
        Groups you made pass to another member. If you're the only one in a group, it goes too.
      </p>
      {errors.form && <p className="account-dialog__error" role="alert">{errors.form}</p>}
    </Modal>
  );
}
