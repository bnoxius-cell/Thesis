import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button, CheckRow, Modal } from "@/shared/ui";
import "./legal.css";

// Asked before any account exists (Figma 468:1711 email, 468:1793 Google; phone sheets 468:1888, 468:1972).
// Email sign-ups already ticked the Terms on the form, so they only give the honest-answers pledge. Google
// sign-ups never saw the form, so they also agree to the Terms here. Nothing is ticked when it opens.
// `google` switches to the Google version; `email` names the Google account when we know it.
export default function SignUpConsentDialog({ google = false, email, busy, onAgree, onCancel }) {
  const [pledge, setPledge] = useState(false);
  const [terms, setTerms] = useState(false);
  const ready = pledge && (terms || !google);

  const submit = (event) => {
    event.preventDefault();
    if (ready && !busy) onAgree();
  };

  return (
    <Modal
      as="form"
      onSubmit={submit}
      className="consent-dialog"
      labelledBy="consent-dialog-title"
      sheet
      busy={busy}
      onClose={onCancel}
      actions={
        <>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={!ready} busy={busy}>
            {busy ? "Creating account" : "I agree, create my account"}
          </Button>
        </>
      }
    >
      <div className="consent-dialog__head">
        <span className="consent-dialog__icon" aria-hidden="true"><ShieldCheck size={22} /></span>
        <div className="consent-dialog__titles">
          <h2 id="consent-dialog-title" className="ui-modal__title">One honest thing, then your account</h2>
          <p className="consent-dialog__subtitle">
            {google
              ? `Signing up with Google${email ? ` as ${email}` : ""}.`
              : "Your account is only created after you agree."}
          </p>
        </div>
      </div>
      <p className="consent-dialog__text">
        StressCare can only help if the answers you give are honest. Check-ins are not a diagnosis and not a
        medical or psychological assessment. They help us fit your plan, sleep suggestion and tips to you.
      </p>
      <div className="consent-dialog__ticks">
        <CheckRow checked={pledge} disabled={busy} onChange={(event) => setPledge(event.target.checked)}>
          I'll be honest and work with StressCare so it can work properly. I understand check-ins are not a
          diagnosis.
        </CheckRow>
        {google && (
          <CheckRow
            checked={terms}
            disabled={busy}
            onChange={(event) => setTerms(event.target.checked)}
            hint="You can read both before you agree."
          >
            I've read and agree to the{" "}
            <a href="/terms-of-service" target="_blank" rel="noopener">Terms of Service</a> and{" "}
            <a href="/privacy-policy" target="_blank" rel="noopener">Privacy Policy</a>.
          </CheckRow>
        )}
      </div>
    </Modal>
  );
}
