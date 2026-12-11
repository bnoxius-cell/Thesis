// The words a class scan is described with, the same for the teacher and the student (plan 44, section 5):
// a reading is how tense a face looked, never a stress level, emotion or diagnosis. Pure.

export const MOMENTS = [
  { value: "before", label: "Before a task" },
  { value: "after", label: "After a task" },
  { value: "other", label: "Other" },
];

// The server's bands (utils/classScan.js SCAN_BANDS), in the order the report counts them.
export const BANDS = [
  { key: "relaxed", label: "Looked relaxed", tone: "good" },
  { key: "neutral", label: "Looked neutral", tone: "neutral" },
  { key: "tense", label: "Looked tense", tone: "watch" },
  { key: "unsure", label: "Couldn't tell", tone: "neutral" },
];
export const bandOf = (key) => BANDS.find((band) => band.key === key) ?? BANDS[BANDS.length - 1];

// "After a task · Quiz 2"
export const scanTitle = ({ moment, note }) =>
  [MOMENTS.find((m) => m.value === moment)?.label ?? "Class scan", note].filter(Boolean).join(" · ");

// A class mood's moments (the server's MOOD_MOMENTS).
export const MOOD_MOMENTS = [
  { value: "before", label: "Before a task" },
  { value: "during", label: "During a task or test" },
  { value: "after", label: "After a task" },
  { value: "other", label: "Other" },
];
export const moodMoment = (moment) => MOOD_MOMENTS.find((m) => m.value === moment)?.label ?? "Class mood";

// "During a task or test · Midterm"
export const moodTitle = ({ moment, note }) => [moodMoment(moment), note].filter(Boolean).join(" · ");
