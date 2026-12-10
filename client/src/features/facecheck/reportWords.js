// Every word of the face check report, for the student who sends it and the teacher who reads it (plan 44,
// section 5 wording rules): an estimate from facial expression, never a stress level or a diagnosis.
import { dayOf } from "@/shared/lib/dates";
import { plural } from "@/shared/lib/plural";

export const REPORT_PATH = "/wellbeing/face-report";
export const REPORT_DAYS = 30;

export const REPORT_CAVEAT = "Estimates from facial expression, not a diagnosis.";
export const SEND_NOTE = "Your teacher will see these numbers for 30 days. You can take it back any time.";

// The report's `trend` (server utils/faceReport.js TRENDS).
const TREND_WORDS = {
  steady: "Steady lately",
  "more-tense": "More tense lately",
  "more-relaxed": "More relaxed lately",
  "not-enough": "Not enough checks yet",
};

// Each reading against the student's own usual, as the teacher reads it (server COMPARISONS).
export const READING_WORDS = {
  "more-tense": "More tense than usual",
  usual: "About usual",
  "more-relaxed": "More relaxed than usual",
  learning: "Too early to compare",
};

const medianValue = (median) => (median === null ? "None" : String(median));

// "Last 30 days · 9 checks."
export const reportPeriod = (report) => `Last ${REPORT_DAYS} days · ${plural(report.count, "check")}.`;

// The three numbers on the student's report (Figma 44-ST-5).
export const studentStats = (report) => [
  { label: "Median tension, out of 100", value: medianValue(report.median) },
  { label: "Blinks a minute", value: report.blinkAverage === null ? "None" : String(report.blinkAverage) },
  { label: "Trend", value: TREND_WORDS[report.trend] },
];

// The three numbers on the teacher's copy (Figma 44-TC-5).
export const teacherStats = (report) => [
  { label: `Face checks in ${REPORT_DAYS} days`, value: String(report.count) },
  { label: "Median tension, out of 100", value: medianValue(report.median) },
  { label: "Trend", value: TREND_WORDS[report.trend] },
];

// "Sent Dec 12 · visible until Jan 11"
export const sentLine = ({ sentAt, expiresAt }) => `Sent ${dayOf(sentAt)} · visible until ${dayOf(expiresAt)}`;

// The check-ins a student chose to include, as rows: [{ key, title, detail }].
export const checkInRows = (checkIns) => [
  ["pss", "PSS-10", 40],
  ["who", "WHO-5", 100],
]
  .filter(([key]) => checkIns?.[key])
  .map(([key, title, max]) => ({ key, title, detail: `${checkIns[key].score} of ${max} · taken ${dayOf(checkIns[key].at)}` }));
