import { useEffect, useState } from "react";
import { saveWorkload } from "@/shared/api/progress";
import { toISODate } from "@/utils/scheduleUtils";

// What this browser last sent for a student, as "day:score:loadScore". Storage can throw (private windows,
// blocked site data): then it just sends again.
const keyFor = (userId) => `stresscare:workload-sent:${userId}`;

function readSent(userId) {
  try {
    return localStorage.getItem(keyFor(userId));
  } catch {
    return null;
  }
}

function writeSent(userId, record) {
  try {
    if (record === null) localStorage.removeItem(keyFor(userId));
    else localStorage.setItem(keyFor(userId), record);
  } catch {
    // It will be sent again next time.
  }
}

// Sends today's workload for the progress charts once the week is loaded, and again only when it differs
// from what was last sent. A failure is silent: the next visit tries again. `data` is useWeekData's and
// `work` is useWorkload's. Returns how many sends have been saved, so a chart can load again.
export default function useWorkloadSnapshot({ userId, data, work }) {
  const [saved, setSaved] = useState(0);
  const score = work.insights.workloadScore;
  const { loadScore } = work;
  // Without the timetable the number would be wrong, and an account with nothing on it has no load to
  // record (a made-up light day would hide the "nothing yet" state).
  const measurable =
    Boolean(userId) && data.status === "ready" && data.overview !== null && (data.tasks.length > 0 || work.hasSchedule);

  useEffect(() => {
    if (!measurable) return;
    const record = `${toISODate(new Date())}:${score}:${loadScore}`;
    if (readSent(userId) === record) return;
    // Remembered before the answer, so moving between pages doesn't send it twice.
    writeSent(userId, record);
    saveWorkload(score, loadScore).then(({ error }) => {
      if (error) writeSent(userId, null);
      else setSaved((n) => n + 1);
    });
  }, [measurable, userId, score, loadScore]);

  return saved;
}
