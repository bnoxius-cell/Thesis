import { fromISODate } from "@/utils/scheduleUtils";

// "Fri, Oct 30" from a YYYY-MM-DD string.
export const shortDate = (iso) =>
  fromISODate(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

const DAY_MS = 24 * 60 * 60 * 1000;

// "Dec 11" from a moment the server sent (an ISO timestamp), in the reader's own time zone.
export const dayOf = (value) => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric" });

const TIME = { hour: "numeric", minute: "2-digit" };

// "10:20 PM" and "Dec 11, 10:20 PM" from a moment the server sent, in the reader's own time zone.
export const timeOf = (value) => new Date(value).toLocaleTimeString("en-US", TIME);
export const dateTimeOf = (value) => new Date(value).toLocaleString("en-US", { month: "short", day: "numeric", ...TIME });

// "Today", "Yesterday" or "12 days ago" for a past moment, counted in calendar days.
export function daysAgoText(value, now = new Date()) {
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.max(0, Math.round((startOfDay(now) - startOfDay(new Date(value))) / DAY_MS));
  if (days === 0) return "Today";
  return days === 1 ? "Yesterday" : `${days} days ago`;
}

// "Nov 10" from a YYYY-MM-DD string, for chart axes and tooltips.
export const monthDay = (iso) => fromISODate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
