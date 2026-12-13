import { fetchFlashcards } from "@/shared/api/flashcards";
import { fetchReviewers } from "@/shared/api/reviewers";
import { fetchTimetable, fetchTimetables } from "@/shared/api/schedules";
import { fetchSubjects } from "@/shared/api/subjects";
import { fetchTasks } from "@/shared/api/tasks";
import { clock, kindName, shortDay, taskDueText } from "@/features/details/detailText";
import { plural } from "@/shared/lib/plural";
import { canShareTask } from "@/shared/lib/taskRules";
import { isUpcomingOneOff } from "@/shared/lib/entryRules";
import { toISODate } from "@/utils/scheduleUtils";

const joined = (...parts) => parts.filter(Boolean).join(" · ");

const hoursText = (hours) => (hours >= 5 ? "5 h or more" : `about ${hours} h`);

const isOwnTimetable = (timetable) => timetable.role === "owner" && !timetable.group;

// The list of timetables comes without entries, so each of the student's own is read for its exams and events.
async function loadOwnEntries() {
  const list = await fetchTimetables();
  if (!list.data) return list;
  const owned = list.data.schedules.filter((s) => isOwnTimetable(s) && s.entryCount > 0);
  const answers = await Promise.all(owned.map((s) => fetchTimetable(s._id)));
  const failed = answers.find((res) => !res.data);
  if (failed) return failed;
  const entries = answers.flatMap(({ data: { schedule } }) =>
    schedule.entries.map((entry) => ({ ...entry, scheduleId: schedule._id, entryId: entry._id })),
  );
  return { data: { entries } };
}

// What the + picker can attach, in the order it lists them. Pure data: a new kind is one entry here and one
// in SHARE_KINDS (same key), which gives its icon, title, staged line and request body.
//   label   the row in the list of kinds
//   name    what one item is called, at the end of a "#" suggestion
//   noun    used in "Search tasks", "No tasks ready to share yet."
//   load    the API call
//   items   the answer's items that can be shared, in the shape SHARE_KINDS[key] takes
//   detail  an item's second line in the picker
export const ATTACH_KINDS = [
  {
    key: "task",
    label: "Task or deadline",
    name: "Task",
    noun: "tasks",
    load: fetchTasks,
    items: ({ tasks }) =>
      tasks
        .filter((task) => !task.isCompleted && canShareTask(task))
        .sort((a, b) => String(a.dueDate || "9").localeCompare(String(b.dueDate || "9"))), // no date goes last
    detail: (task) => joined(task.dueDate && `Due ${taskDueText(task)}`, task.hours > 0 && hoursText(task.hours)),
  },
  {
    key: "timetable",
    label: "Class timetable",
    name: "Timetable",
    noun: "timetables",
    load: fetchTimetables,
    items: ({ schedules }) => schedules.filter((s) => isOwnTimetable(s) && s.entryCount > 0),
    detail: (timetable) => `${timetable.entryCount} ${timetable.entryCount === 1 ? "entry" : "entries"}`,
  },
  {
    key: "event",
    label: "Exam or event",
    name: "Exam or event",
    noun: "exams or events",
    load: loadOwnEntries,
    items: ({ entries }) => {
      const today = toISODate(new Date());
      return entries
        .filter((entry) => isUpcomingOneOff(entry, today))
        .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
    },
    detail: (entry) => joined(kindName(entry.kind), shortDay(entry.date), clock(entry.startTime)),
  },
  {
    key: "subject",
    label: "Subject",
    name: "Subject",
    noun: "subjects",
    load: fetchSubjects,
    items: ({ subjects }) => subjects,
    detail: (subject) => subject.code || "",
  },
  {
    key: "reviewer",
    label: "Reviewer",
    name: "Reviewer",
    noun: "reviewers",
    load: fetchReviewers,
    items: ({ reviewers }) => reviewers.filter((r) => r.shareable && r.status === "ready" && r.questionCount > 0),
    detail: (reviewer) => joined(reviewer.course, plural(reviewer.questionCount, "question")),
  },
  {
    key: "deck",
    label: "Flashcard deck",
    name: "Flashcard deck",
    noun: "decks",
    load: fetchFlashcards,
    items: ({ decks }) => decks.filter((deck) => deck.cards > 0),
    detail: (deck) => joined(deck.course, plural(deck.cards, "card")),
  },
];
