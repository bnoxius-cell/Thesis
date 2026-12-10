import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  FileText,
  FolderOpen,
  GraduationCap,
  HeartPulse,
  House,
  ListChecks,
  Moon,
  Settings,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import { sectionFor } from "@/features/settings/settingsSections";

// The sidebar, as drawn in Figma 16:3. An item is lit when its `isActive` says so for the current
// location; the rules read path, query and hash, and no two items can be lit at once (Plan is not
// lit on Tasks, Overview is not lit on Check-ins).
// `badge` names a count from useUnread, `badgeNoun` is what a screen reader hears after it.

const under = (pathname, base) => pathname === base || pathname.startsWith(`${base}/`);
const param = ({ search }, key) => new URLSearchParams(search).get(key);

const onPlan = (loc) => under(loc.pathname, "/plan");
// Practice covers the reviewer and flashcard pages too: they belong to it. Files covers its folder pages.
const onStudyPractice = (loc) =>
  under(loc.pathname, "/study/practice") || under(loc.pathname, "/study/reviewers") || under(loc.pathname, "/study/flashcards");
const onStudyFiles = (loc) => under(loc.pathname, "/study/files");
const onWellbeing = (loc) => under(loc.pathname, "/wellbeing");
const onProgress = (loc) => under(loc.pathname, "/wellbeing/progress");

export const NAV_GROUPS = [
  {
    key: "main",
    items: [
      { key: "home", label: "Home", to: "/home", icon: House, isActive: (loc) => under(loc.pathname, "/home") },
      { key: "plan", label: "Plan", to: "/plan", icon: CalendarDays, isActive: (loc) => onPlan(loc) && param(loc, "view") !== "tasks" },
      { key: "tasks", label: "Tasks", to: "/plan?view=tasks", icon: ListChecks, isActive: (loc) => onPlan(loc) && param(loc, "view") === "tasks" },
    ],
  },
  {
    key: "study",
    label: "Study",
    items: [
      {
        key: "subjects",
        label: "Subjects",
        to: "/study",
        icon: BookOpen,
        isActive: (loc) => under(loc.pathname, "/study") && !onStudyPractice(loc) && !onStudyFiles(loc),
      },
      { key: "practice", label: "Practice", to: "/study/practice", icon: FileText, isActive: onStudyPractice },
      // The Files tab and its folder pages.
      { key: "files", label: "Files", to: "/study/files", icon: FolderOpen, isActive: onStudyFiles },
    ],
  },
  {
    key: "wellbeing",
    label: "Wellbeing",
    items: [
      {
        key: "overview",
        label: "Overview",
        to: "/wellbeing",
        icon: HeartPulse,
        isActive: (loc) => onWellbeing(loc) && !onProgress(loc) && loc.hash !== "#feeling" && loc.hash !== "#sleep",
      },
      { key: "progress", label: "Progress", to: "/wellbeing/progress", icon: TrendingUp, isActive: onProgress },
      { key: "checkins", label: "Check-ins", to: "/wellbeing#feeling", icon: ClipboardCheck, isActive: (loc) => onWellbeing(loc) && loc.hash === "#feeling" },
      { key: "sleep", label: "Sleep plan", to: "/wellbeing#sleep", icon: Moon, isActive: (loc) => onWellbeing(loc) && loc.hash === "#sleep" },
    ],
  },
  {
    key: "people",
    label: "People",
    items: [
      {
        key: "groups",
        label: "Groups",
        to: "/people",
        icon: Users,
        badge: "groupsUnread",
        badgeNoun: "groups with new messages",
        isActive: (loc) => loc.pathname === "/people" || under(loc.pathname, "/people/groups"),
      },
      {
        key: "friends",
        label: "Friends",
        to: "/people/friends",
        icon: UserPlus,
        badge: "friendRequests",
        badgeNoun: "friend requests",
        isActive: (loc) => loc.pathname === "/people/friends",
      },
    ],
  },
];

// Faculty accounts only (plan 44, frame 486:2804): the sidebar adds this group under People. The phone's
// bottom bar stays at five, so on a phone faculty reach it from the avatar menu.
export const FACULTY_GROUP = {
  key: "faculty",
  label: "Faculty",
  items: [{ key: "teaching", label: "Teaching", to: "/teaching", icon: GraduationCap, isActive: (loc) => under(loc.pathname, "/teaching") }],
};

// Pinned to the bottom. Log out is not a place, so it lives in Sidebar as a button.
export const SETTINGS_ITEM = {
  key: "settings",
  label: "Settings",
  to: "/settings",
  icon: Settings,
  isActive: (loc) => under(loc.pathname, "/settings") && Boolean(sectionFor(loc.pathname.split("/")[2])),
};

export const ALL_ITEMS = [...[...NAV_GROUPS, FACULTY_GROUP].flatMap((group) => group.items), SETTINGS_ITEM];

// The phone's bottom bar: five places, each lit for its whole area (Tasks lights Plan, a friend's
// profile lights People, Profile and Settings light none). `badge` reads the shared unread counts.
export const PHONE_ITEMS = [
  { key: "home", label: "Home", to: "/home", icon: House, isActive: (loc) => under(loc.pathname, "/home") },
  { key: "plan", label: "Plan", to: "/plan", icon: CalendarDays, isActive: onPlan },
  { key: "study", label: "Study", to: "/study", icon: BookOpen, isActive: (loc) => under(loc.pathname, "/study") },
  { key: "wellbeing", label: "Wellbeing", to: "/wellbeing", icon: HeartPulse, isActive: onWellbeing },
  {
    key: "people",
    label: "People",
    to: "/people",
    icon: Users,
    badge: ({ groupsUnread, friendRequests }) => groupsUnread + friendRequests,
    badgeNoun: "new in People",
    isActive: (loc) => under(loc.pathname, "/people"),
  },
];
