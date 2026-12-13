import { fetchFlashcards } from "@/shared/api/flashcards";
import { fetchReviewers } from "@/shared/api/reviewers";
import { fetchTimetables } from "@/shared/api/schedules";
import { fetchSubjects } from "@/shared/api/subjects";
import { fetchTasks } from "@/shared/api/tasks";
import { taskDueText } from "@/features/details/detailText";
import { plural } from "@/shared/lib/plural";
import { canShareTask } from "@/shared/lib/taskRules";

const joined = (...parts) => parts.filter(Boolean).join(" · ");

const hoursText = (hours) => (hours >= 5 ? "5 h or more" : `about ${hours} h`);

// What the + picker can attach, in the order it lists them. Pure data: a new kind is one entry here and one
// in SHARE_KINDS (same key), which gives its icon, title, staged line and request body.
//   label   the row in the list of kinds
//   noun    used in "Search tasks", "No tasks ready to share yet."
//   load    the API call
//   items   the answer's items that can be shared, in the shape SHARE_KINDS[key] takes
//   detail  an item's second line in the picker
export const ATTACH_KINDS = [
  {
    key: "task",
    label: "Task or deadline",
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
    noun: "timetables",
    load: fetchTimetables,
    items: ({ schedules }) => schedules.filter((s) => s.role === "owner" && !s.group && s.entryCount > 0),
    detail: (timetable) => `${timetable.entryCount} ${timetable.entryCount === 1 ? "entry" : "entries"}`,
  },
  {
    key: "subject",
    label: "Subject",
    noun: "subjects",
    load: fetchSubjects,
    items: ({ subjects }) => subjects,
    detail: (subject) => subject.code || "",
  },
  {
    // The list doesn't say whether a reviewer still has its file's name; the server refuses those on send.
    key: "reviewer",
    label: "Reviewer",
    noun: "reviewers",
    load: fetchReviewers,
    items: ({ reviewers }) => reviewers.filter((r) => r.status === "ready" && r.questionCount > 0),
    detail: (reviewer) => joined(reviewer.course, plural(reviewer.questionCount, "question")),
  },
  {
    key: "deck",
    label: "Flashcard deck",
    noun: "decks",
    load: fetchFlashcards,
    items: ({ decks }) => decks.filter((deck) => deck.cards > 0),
    detail: (deck) => joined(deck.course, plural(deck.cards, "card")),
  },
];
