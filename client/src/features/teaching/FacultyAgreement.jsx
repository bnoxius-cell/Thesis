import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Button, Card } from "@/shared/ui";
import NotFound from "@/app/NotFound";
import usePageTitle from "@/app/usePageTitle";
import { useAuth } from "@/pages/authentication/AuthContext";
import { acceptFacultyAgreement } from "@/shared/api/classes";
import { AGREEMENT_POINTS, AGREEMENT_TITLE, FACULTY_AGREEMENT_VERSION } from "./copy";
import "@/shared/ui/classroom.css";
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
    <div className="classroom-focus">
      <button type="button" className="classroom-exit" onClick={() => navigate("/home")}>Exit</button>
      <div className="classroom-focus__screen">
        <Card className="classroom-card">
          <h1 className="classroom-heading">{AGREEMENT_TITLE}</h1>
          <ul className="teach-points">
            {AGREEMENT_POINTS.map((point) => <li key={point}>{point}</li>)}
          </ul>
          {error && <p className="classroom-dialog-error" role="alert">{error}</p>}
          <div className="classroom-actions">
            <Button busy={busy} onClick={agree}>I agree</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
