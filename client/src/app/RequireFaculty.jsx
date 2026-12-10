import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/pages/authentication/AuthContext";
import NotFound from "./NotFound";

// Layout route for the faculty pages, inside RequireAuth. The server answers faculty requests from anyone else
// with a 404, so they see the same page as any address that doesn't exist. Faculty who haven't accepted the
// current Faculty agreement go to it first. `shell` keeps the signed-in header on the not-found page.
export default function RequireFaculty({ shell = false }) {
  const { userData } = useAuth();
  const { pathname } = useLocation();
  if (!userData?.isFaculty) return <NotFound shell={shell} />;
  if (userData.facultyAgreementNeeded) return <Navigate to="/teaching/agreement" replace state={{ from: pathname }} />;
  return <Outlet />;
}
