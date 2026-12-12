import { PSS_VALID_DAYS, WHO_VALID_DAYS, differenceInDays } from "../../utils/workload.js";

// When each check-in is due. It can be taken again at any time. Pure, so it can be reused and tested on
// its own.

// PSS-10 comes first when both are due.
export const SURVEY_KINDS = ["pss", "who"];

const SURVEYS = {
  pss: { validDays: PSS_VALID_DAYS, lastField: "lastPSSSubmission" },
  who: { validDays: WHO_VALID_DAYS, lastField: "lastWHOSubmission" },
};

// Answers { kind, due, dueInDays }. A check-in never taken is due at once (the baseline at first use).
export function surveyDue(kind, user, now) {
  const { validDays, lastField } = SURVEYS[kind];
  const last = user?.[lastField];
  const daysAgo = last ? Math.max(0, -differenceInDays(last, now)) : Infinity;
  const dueInDays = Math.max(0, validDays - daysAgo);
  return { kind, due: dueInDays === 0, dueInDays };
}

// The first check-in that is due (PSS-10 before WHO-5), or null.
export function nextDueSurvey(user, now) {
  if (!user) return null;
  return SURVEY_KINDS.map((kind) => surveyDue(kind, user, now)).find((status) => status.due) ?? null;
}

export const daysLabel = (days) => `${days} ${days === 1 ? "day" : "days"}`;
