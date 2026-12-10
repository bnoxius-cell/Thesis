import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Button, Card } from "@/shared/ui";
import NotFound from "@/app/NotFound";
import usePageTitle from "@/app/usePageTitle";
import { useAuth } from "@/pages/authentication/AuthContext";
import { acceptFacultyAgreement } from "@/shared/api/classes";
import { AGREEMENT_POINTS, AGREEMENT_TITLE, FACULTY_AGREEMENT_VERSION } from "./copy";
import "./teaching.css";

// /teaching/agreement (Figma 44-FA-1 486:2690). RequireFaculty sends faculty here until they accept; then the
// account is read again and they go on to the page they asked for.
export default function FacultyAgreement() {
  const { userData, getUserData } = useAuth();
  const navigate = useNavigate();
  const from = useLocation().state?.from;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  usePageTitle("Faculty agreement");

  if (!userData?.isFaculty) return <NotFound />;
  if (!userData.facultyAgreementNeeded) return <Navigate to={typeof from === "string" ? from : "/teaching"} replace />;

  const agree = async () => {
    setBusy(true);
    setError("");
    const { error: failure } = await acceptFacultyAgreement(FACULTY_AGREEMENT_VERSION);
    const refreshed = failure ? null : await getUserData();
    setBusy(false);
    if (failure) setError(failure);
    else if (!refreshed) setError("You've agreed, but we couldn't refresh your account. Tap I agree again.");
  };

  return (
    <div className="teach-focus">
      <button type="button" className="teach-exit" onClick={() => navigate("/home")}>Exit</button>
      <div className="teach-focus__screen">
        <Card className="teach-card">
          <h1 className="teach-heading">{AGREEMENT_TITLE}</h1>
          <ul className="teach-points">
            {AGREEMENT_POINTS.map((point) => <li key={point}>{point}</li>)}
          </ul>
          {error && <p className="teach-dialog-error" role="alert">{error}</p>}
          <div className="teach-actions">
            <Button busy={busy} onClick={agree}>I agree</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
