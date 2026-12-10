import { monthDay, shortDate } from "@/shared/lib/dates";

// Turns the admin overview into the points the chart kit draws. Pure, so the wording and the "week in
// progress" rules are easy to check. The newest day and week come last, and are the ones still counting.

const isLast = (list, index) => index === list.length - 1;

export const dailyPoints = (daily) => daily.map(({ day, activeUsers, signIns }, i) => ({
  title: isLast(daily, i) ? `Today, ${monthDay(day)}` : shortDate(day),
  label: isLast(daily, i) ? "Today" : monthDay(day),
  value: activeUsers,
  details: [{ label: "Sign-ins", value: signIns }],
}));

// One point per week. `valueOf(row)` is the number, `detailsOf(row)` the extra tooltip lines.
export const weeklyPoints = (weekly, valueOf, detailsOf) => weekly.map((row, i) => ({
  title: isLast(weekly, i) ? `This week, from ${monthDay(row.week)}` : `Week of ${monthDay(row.week)}`,
  label: isLast(weekly, i) ? "Now" : monthDay(row.week),
  value: valueOf(row),
  emptyText: isLast(weekly, i) ? "Week in progress" : "Too few people",
  details: detailsOf?.(row),
}));

export const hasAverage = (weekly, measure) => weekly.some((row) => row[measure].average !== null);

// What the five tiles at the top say. A hint explains the number in words, and says so plainly when it is zero.
export function tiles(totals) {
  const { people, verified, activeToday, activeThisWeek, signUpsThisWeek, checkinsThisWeek } = totals;
  return [
    { key: "people", label: "People", value: people, hint: signUpsThisWeek ? `${signUpsThisWeek} new this week` : "None new this week" },
    { key: "today", label: "Active today", value: activeToday, hint: `of ${verified} people` },
    {
      key: "week",
      label: "Active this week",
      value: activeThisWeek,
      hint: verified ? `${Math.round((activeThisWeek / verified) * 100)}% of people` : "Nobody yet",
    },
    { key: "signUps", label: "Sign-ups this week", value: signUpsThisWeek, hint: signUpsThisWeek ? "Week in progress" : "Nobody yet" },
    { key: "checkins", label: "Check-ins this week", value: checkinsThisWeek, hint: checkinsThisWeek ? "Week in progress" : "None yet" },
  ];
}

// "Is it helping?": one outcome per measure, from the API's effectiveness. `parts` is null where the API
// hid the split (fewer than minGroup people), so the card says so instead of drawing it.
const OUTCOMES = [
  { key: "pss", title: "Stress (PSS-10)" },
  { key: "who", title: "Wellbeing (WHO-5)" },
  { key: "load", title: "Workload" },
];
export const outcomes = (effectiveness) => OUTCOMES.map(({ key, title }) => {
  const { n, better, same, worse } = effectiveness[key];
  return {
    key,
    title,
    n,
    parts: better === null ? null : [
      { label: `${better} better`, value: better, tone: "good" },
      { label: `${same} about the same`, value: same, tone: "same" },
      { label: `${worse} worse`, value: worse, tone: "watch" },
    ],
  };
});

export const HEATMAP_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const HEATMAP_PARTS = ["Morning", "Afternoon", "Evening", "Night"];
const HEAT_STEPS = 4;
const peopleText = (count) => (count === 1 ? "1 person" : `${count} people`);

// The heatmap's rows from the API's people[day][part] (null where too few people). A cell's level is its
// share of the busiest cell in four steps, so any count above 0 shows at least the lightest step; 0 is
// level 0 and a hidden cell stays null.
export function heatmapRows(people, minGroup) {
  const largest = Math.max(0, ...people.flat().filter((count) => count !== null));
  return people.map((parts, i) => ({
    label: HEATMAP_DAYS[i],
    cells: parts.map((count, j) => ({
      level: count === null ? null : count && Math.ceil((count / largest) * HEAT_STEPS),
      text: `${HEATMAP_DAYS[i]} ${HEATMAP_PARTS[j].toLowerCase()}: ${count === null ? `fewer than ${minGroup} people` : peopleText(count)}`,
    })),
  }));
}

export const hasHeatmap = (people) => people.flat().some((count) => count > 0);

// Each thing students do, added up over the weeks on screen, biggest first. `labels` is the API's usageLabels.
export const usageRows = (weekly, labels) => Object.entries(labels)
  .map(([key, label]) => ({ label, value: weekly.reduce((sum, row) => sum + (row.usage[key] ?? 0), 0) }))
  .sort((a, b) => b.value - a.value);
