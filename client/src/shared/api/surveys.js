import { get, post } from "./http";

// The check-ins. The server works the score out from the answers (it ignores any score sent), so only
// the picked answer values go up, in question order. `acknowledged` says the student ticked the honesty
// gate; without it the server refuses with code "needs_ack" and saves nothing.
// Answers { data: { score } } or { error, code }.
export const submitSurvey = (kind, responses, { acknowledged = false } = {}) =>
  post(`/api/surveys/${kind}`, { acknowledged, responses });

// The last 5 results of each check-in, newest first: { pss: [{ score, createdAt }], who: [...] }.
export const fetchSurveyHistory = () => get("/api/surveys/history");
