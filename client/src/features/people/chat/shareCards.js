import { BookOpen, Calendar, CalendarDays, ClipboardCheck, Clock, FileText, Layers, ListChecks } from "lucide-react";
import { kindName, shortDay, taskDueText, timeSpan } from "@/features/details/detailText";
import { timeRangeText } from "@/features/plan/entryTime";
import { deckHref, FLASHCARDS_TAB } from "@/features/flashcards/flashcardLinks";
import { saveFromMessage } from "@/shared/api/groups";
import { importSharedTimetable } from "@/shared/api/schedules";
import { importSharedTask } from "@/shared/api/tasks";
import { dueChip, dueWords } from "@/shared/lib/dueChip";
import { WEEKDAYS } from "@/utils/scheduleUtils";

const entriesText = (entries) => {
  const word = entries.every((e) => e.kind === "class") ? ["class", "classes"] : ["entry", "entries"];
  return `${entries.length} ${entries.length === 1 ? word[0] : word[1]}`;
};

// "Mon, Wed 8:00 to 9:30 · Rm 3" for one class time on a shared subject.
const classTimeText = (time) => {
  const days = WEEKDAYS.filter((day) => time.days.includes(day.value)).map((day) => day.short).join(", ");
  return [`${days} ${timeRangeText(time.startTime, time.endTime)}`, time.location].filter(Boolean).join(" · ");
};

// Due soon reads as a warning, past due as a problem, anything further out as plain information.
const dueTone = (days) => (days < 0 ? "danger" : days < 7 ? "watch" : "neutral");

// The countdown on an exam or event. A date that has gone by is information, not something overdue.
const countdownChip = (date, now) => {
  const { days } = dueChip(date, now);
  if (days < 0) return { label: "Passed", tone: "neutral" };
  const label = days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
  return { label, tone: dueTone(days) };
};

// How each shared card looks and what its button does, by message type (Figma SH-2; the timetable keeps 64:302).
//   field        where the snapshot sits on the message
//   icon         the lucide icon on the card's tile
//   inline       the timetable's older layout: icon beside the name, no kind label, a chip once added
//   eyebrow      the kind label above the name (every layout but inline)
//   head         optional (message) => { icon, eyebrow }, for a type whose two depend on what was shared
//   closed       optional (message, now) => true once it is too late to add, so no button is drawn
//   title, sub   the card's two text lines, from the message (and who sent it, for the timetable)
//   detail       optional (message) => the line without the sender, for a Shared tab row; `sub` otherwise
//   chip         optional { label, tone } under the text, from the message and the current time
//   rows         optional (message) => [{ icon, text }] short lines under the text (a subject's class times)
//   note         optional line above the button
//   own          true when the sender's own card says "Shared by you." in place of the button
//   action, busy, done      the button's label, its label while working, and the label once it is in
//   toast        what the toast says after a successful add
//   add          async (plan, message) => the request's { data } or { error }; `plan` is { groupId, onAdded }
//   alreadyIs409 a 409 means the student already has it, so the card just shows the done state
//   open         optional { label, to(saved), fallback } link on the done row; `saved` is what the save answered
export const SHARE_CARDS = {
  schedule: {
    field: "schedule",
    icon: CalendarDays,
    inline: true,
    eyebrow: "Timetable",
    title: (m) => m.schedule.title,
    sub: (m, by) => `${entriesText(m.schedule.entries ?? [])}, shared by ${by}`,
    detail: (m) => entriesText(m.schedule.entries ?? []),
    action: "Add to my plan",
    busy: "Adding...",
    done: "In your plan",
    toast: "Added to your plan.",
    add: (plan, m) => importSharedTimetable(plan.groupId, m._id, m.schedule.entries.map((e) => e._id)),
  },
  task: {
    field: "task",
    icon: ListChecks,
    eyebrow: "Task",
    own: true,
    title: (m) => m.task.title,
    sub: (m) => [
      m.task.dueDate && `Due ${taskDueText(m.task)}`,
      m.task.hours > 0 && `about ${Number(m.task.hours.toFixed(1))} h`,
    ].filter(Boolean).join(" · "),
    chip: (m, now) => m.task.dueDate && { label: dueWords(m.task.dueDate, now), tone: dueTone(dueChip(m.task.dueDate, now).days) },
    action: "Add to my plan",
    busy: "Adding...",
    done: "In your plan",
    toast: "Added to your plan.",
    alreadyIs409: true,
    add: (plan, m) => importSharedTask(m.task.shareTag, { groupId: plan.groupId, messageId: m._id }),
  },
  event: {
    field: "event",
    head: (m) => ({ icon: m.event.kind === "exam" ? ClipboardCheck : Calendar, eyebrow: kindName(m.event.kind) }),
    own: true,
    title: (m) => m.event.title,
    sub: (m) => [shortDay(m.event.date), timeSpan(m.event.startTime, m.event.endTime), m.event.location].filter(Boolean).join(" · "),
    chip: (m, now) => countdownChip(m.event.date, now),
    closed: (m, now) => dueChip(m.event.date, now).days < 0,
    action: "Add to my plan",
    busy: "Adding...",
    done: "In your plan",
    toast: "Added to your plan.",
    add: (plan, m) => importSharedTimetable(plan.groupId, m._id, [m.event._id]),
  },
  reviewer: {
    field: "reviewer",
    icon: FileText,
    eyebrow: "Reviewer",
    own: true,
    title: (m) => m.reviewer.title,
    sub: (m) => [m.reviewer.course, `${m.reviewer.questionCount} ${m.reviewer.questionCount === 1 ? "question" : "questions"}`].filter(Boolean).join(" · "),
    note: "The questions open after you save it.",
    action: "Save to Study",
    busy: "Saving...",
    done: "Saved to Study",
    toast: "Saved to your Study.",
    alreadyIs409: true,
    add: (plan, m) => saveFromMessage(plan.groupId, m._id),
    open: { label: "Open", to: (saved) => `/study/reviewers/${saved._id}`, fallback: "/study/practice" },
  },
  subject: {
    field: "subject",
    icon: BookOpen,
    eyebrow: "Subject",
    own: true,
    title: (m) => m.subject.name,
    sub: (m) => [m.subject.code, m.subject.term].filter(Boolean).join(" · "),
    rows: (m) => m.subject.classTimes.map((time) => ({ icon: Clock, text: classTimeText(time) })),
    action: "Add to my subjects",
    busy: "Adding...",
    done: "In your subjects",
    toast: "Added to your subjects.",
    alreadyIs409: true,
    add: (plan, m) => saveFromMessage(plan.groupId, m._id),
    open: { label: "Open", to: (saved) => `/study/subjects/${saved._id}`, fallback: "/study" },
  },
  deck: {
    field: "deck",
    icon: Layers,
    eyebrow: "Flashcard deck",
    own: true,
    title: (m) => m.deck.title,
    sub: (m) => [m.deck.course, `${m.deck.cardCount} ${m.deck.cardCount === 1 ? "card" : "cards"}`].filter(Boolean).join(" · "),
    action: "Save deck",
    busy: "Saving...",
    done: "Saved to Study",
    toast: "Saved to your Study.",
    alreadyIs409: true,
    add: (plan, m) => saveFromMessage(plan.groupId, m._id),
    open: { label: "Open", to: (saved) => deckHref(saved._id), fallback: FLASHCARDS_TAB },
  },
};
