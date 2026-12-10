import { useMemo } from "react";
import {
  buildWeek, computeWorkload, getTaskMetrics, surveyStatus, examsToTasks, examPressure, heaviestDay,
  PSS_VALID_DAYS, WHO_VALID_DAYS,
} from "@/utils/workload";
import { buildFocus } from "@/utils/todayFocus";
import { toWeekReading } from "@/utils/weekReading";
import { isStrained } from "@/utils/suggestions";

const DEFAULT_PROFILE = {
  studyHoursPerDay: 4,
  sleepHours: 8,
  travelMinutesPerDay: 0,
  hasRegularSleepSchedule: true,
  usualSleepStart: "23:00",
  wellbeingGoal: "steady",
};

// What the week maths reads from the account, with the same defaults the old pages used.
export function profileFromUser(u) {
  if (!u) return DEFAULT_PROFILE;
  return {
    studyHoursPerDay: u.studyHoursPerDay || 4,
    sleepHours: u.sleepHours ?? 8,
    travelMinutesPerDay: u.travelMinutesPerDay ?? 0,
    hasRegularSleepSchedule: u.hasRegularSleepSchedule !== false,
    usualSleepStart: u.usualSleepStart || DEFAULT_PROFILE.usualSleepStart,
    wellbeingGoal: u.wellbeingGoal || "steady",
  };
}

// Turns the loaded tasks, timetable and account into what the pages show. Pure maths on its inputs:
// no fetching and no state, so any screen can call it with the same data. A check-in older than its
// window no longer describes the student, so it stays out of the score (surveyStatus).
export default function useWorkload({ tasks, overview, userData, now }) {
  // Kept apart from the clock so their identity only changes with the account and the timetable, which
  // lets move suggestions skip a recompute on every minute tick.
  const profile = useMemo(() => profileFromUser(userData), [userData]);
  const exams = useMemo(() => overview?.upcomingExams || [], [overview]);
  const examTasks = useMemo(() => examsToTasks(exams), [exams]);

  return useMemo(() => {
    const activeTasks = tasks.filter((task) => !task.isCompleted);
    const enrichedTasks = activeTasks
      .map((task) => ({ ...task, ...getTaskMetrics(task, now) }))
      .sort((a, b) => b.workload - a.workload);
    const hasSchedule = Boolean(overview?.scheduleCount && overview?.entryCount);
    // Exams in the timetable become study work due on the exam date, so the week plans around them.
    const plannedTasks = [...activeTasks, ...examTasks];
    const week = buildWeek(plannedTasks, profile, overview, now);
    const pss = surveyStatus(userData?.latestPSSScore ?? null, userData?.lastPSSSubmission || null, PSS_VALID_DAYS, now);
    const who = surveyStatus(userData?.latestWHOScore ?? null, userData?.lastWHOSubmission || null, WHO_VALID_DAYS, now);
    const insights = computeWorkload({
      tasks: plannedTasks, profile, days: week, pssScore: pss.score, whoScore: who.score, hasSchedule,
      pssStatus: pss.status, whoStatus: who.status, pssAgeDays: pss.ageDays, whoAgeDays: who.ageDays, now, exams,
    });
    // The workload alone, without the check-ins: the progress charts compare it next to them, so they
    // must not be counted twice.
    const { workloadScore: loadScore } = computeWorkload({
      tasks: plannedTasks, profile, days: week, pssScore: null, whoScore: null, hasSchedule, now, exams,
    });
    return {
      loadScore,
      profile,
      examTasks,
      strained: isStrained({ band: insights.band, pssScore: pss.score, whoScore: who.score }),
      enrichedTasks,
      hasSchedule,
      week,
      insights,
      nextExam: examPressure(exams, now).next,
      today: week[0],
      focus: buildFocus({ today: week[0], tomorrow: week[1], tasks: enrichedTasks, now }),
      reading: toWeekReading({ insights, plannedTasks, now }),
      heaviest: heaviestDay(week),
    };
  }, [tasks, overview, userData, now, profile, exams, examTasks]);
}
