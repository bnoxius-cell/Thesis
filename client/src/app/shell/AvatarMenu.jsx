import { ChartColumn, Compass, GraduationCap, LifeBuoy, LogOut, MessageSquarePlus, School, Settings, Sparkles, User } from "lucide-react";
import { useAuth } from "@/pages/authentication/AuthContext";
import { Avatar, Badge, Chip, Menu, MenuDivider, MenuItem } from "@/shared/ui";
import useFeedback from "@/features/feedback/useFeedback";
import useWhatsNew from "@/features/whats-new/useWhatsNew";

// The student's menu in the page header (Figma 20:68): who is signed in, then Profile, Classes, Settings,
// Help and contacts, Send feedback, Take the tour (replays the welcome tour), What's new, Teaching (faculty only),
// Admin (an admin account only, Figma 460:4645) and Log out. Log out is a plain row, not red: signing out is not a danger.
// Focus returns to the picture when the menu closes by keyboard.
export default function AvatarMenu() {
  const { userData, logout } = useAuth();
  const name = userData?.name || "Student";
  const { hasUnseen } = useWhatsNew();
  const { openFeedback } = useFeedback();

  return (
    <Menu
      align="end"
      label="Your account"
      menuClassName="shell-menu"
      trigger={(props) => (
        <button type="button" className="shell-avatar-btn" aria-label="Your account" {...props}>
          <Avatar name={name} src={userData?.avatar} />
        </button>
      )}
    >
      <div className="shell-account" role="presentation">
        <Avatar name={name} src={userData?.avatar} />
        <div className="shell-account__who">
          <p className="shell-account__name">{name}</p>
          <p className="shell-account__role">Student account</p>
        </div>
      </div>
      <MenuDivider />
      <MenuItem to="/profile" icon={User}>Profile</MenuItem>
      <MenuItem to="/classes" icon={School}>Classes</MenuItem>
      <MenuItem to="/settings" icon={Settings}>Settings</MenuItem>
      <MenuItem to="/settings/help" icon={LifeBuoy}>Help and contacts</MenuItem>
      <MenuItem icon={MessageSquarePlus} onSelect={openFeedback}>Send feedback</MenuItem>
      <MenuItem to="/home?tour=1" icon={Compass}>Take the tour</MenuItem>
      <MenuItem to="/settings/whats-new" icon={Sparkles} aria-label={hasUnseen ? "What's new, new updates" : undefined}>
        What's new
        {hasUnseen && <Badge dot />}
      </MenuItem>
      {userData?.isFaculty && <MenuItem to="/teaching" icon={GraduationCap}>Teaching</MenuItem>}
      {userData?.isAdmin && (
        <MenuItem to="/admin" icon={ChartColumn}>
          <span className="shell-menu__admin">
            Admin
            <Chip tone="neutral">Admins only</Chip>
          </span>
        </MenuItem>
      )}
      <MenuDivider />
      <MenuItem icon={LogOut} onSelect={() => logout()}>Log out</MenuItem>
    </Menu>
  );
}
