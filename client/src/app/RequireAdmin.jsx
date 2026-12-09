import { Outlet } from "react-router-dom";
import { useAuth } from "@/pages/authentication/AuthContext";
import NotFound from "./NotFound";

// Layout route for the admin pages, inside RequireAuth. The server decides who is an admin (`isAdmin` on the
// account, from ADMIN_EMAILS) and answers every admin request from anyone else with a 404, so a student who types
// the address sees the same page as any address that doesn't exist.
export default function RequireAdmin() {
  const { userData } = useAuth();
  return userData?.isAdmin ? <Outlet /> : <NotFound shell />;
}
