import { CHECKIN_RETAKE_DAYS, PSS_VALID_DAYS, WHO_VALID_DAYS, differenceInDays } from "../../utils/workload.js";

// When each check-in is due, and when it may be taken again. Pure, so it can be reused and tested on its
// own. The server enforces the retake wait (server/utils/checkinTiming.js).

// PSS-10 comes first when both are due.
export const SURVEY_KINDS = ["pss", "who"];

const SURVEYS = {
  pss: { validDays: PSS_VALID_DAYS, lastField: "lastPSSSubmission" },
  who: { validDays: WHO_VALID_DAYS, lastField: "lastWHOSubmission" },
};

// Answers { kind, due, dueInDays, blocked, retakeInDays }. A check-in never taken is due at once (the
// baseline at first use) and never blocked.
export function surveyDue(kind, user, now) {
  const { validDays, lastField } = SURVEYS[kind];
  const last = user?.[lastField];
  const daysAgo = last ? Math.max(0, -differenceInDays(last, now)) : Infinity;
  const dueInDays = Math.max(0, validDays - daysAgo);
  const retakeInDays = Math.max(0, CHECKIN_RETAKE_DAYS - daysAgo);
  return { kind, due: dueInDays === 0, dueInDays, blocked: retakeInDays > 0, retakeInDays };
}

// The first check-in that is due (PSS-10 before WHO-5), or null.
export function nextDueSurvey(user, now) {
  if (!user) return null;
  return SURVEY_KINDS.map((kind) => surveyDue(kind, user, now)).find((status) => status.due) ?? null;
}

export const daysLabel = (days) => `${days} ${days === 1 ? "day" : "days"}`;
