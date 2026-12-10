// The words for the progress screens, from the API's answer. Pure, so every sparse case is unit tested.
import { resultWords } from "@/features/checkin/resultWords";
import { BAND_TONE } from "@/features/workload/bandTone";
import { monthDay, shortDate } from "@/shared/lib/dates";
import { plural } from "@/shared/lib/plural";
import { fromISODate, toISODate } from "@/utils/scheduleUtils";
import { BAND_KEY } from "@/utils/weekReading";
import { BAND_LABEL, bandFor } from "@/utils/workload";

export const RANGE_OPTIONS = [
  { value: "7d", label: "7 days", days: 7 },
  { value: "30d", label: "30 days", days: 30 },
  { value: "all", label: "All time" },
];

// The three things a student can compare. `verdicts` are the chip words when it changed.
export const MEASURES = [
  { key: "pss", name: "Stress (PSS-10)", noun: "stress", hint: "Lower is better", tone: "accent", max: 40, verdicts: { better: "Better", worse: "Worse" } },
  { key: "who", name: "Wellbeing (WHO-5)", noun: "wellbeing", hint: "Higher is better", tone: "good", max: 100, verdicts: { better: "Better", worse: "Worse" } },
  { key: "load", name: "Workload", noun: "workload", hint: "Lower is lighter", tone: "violet", max: 100, verdicts: { better: "Lighter", worse: "Heavier" } },
];

export const CAPTION =
  "This compares your own answers over time. It can't prove the app caused the change, but it shows the direction. It is not a diagnosis.";

export const CITATIONS =
  "PSS-10 (Cohen, Kamarck and Mermelstein, 1983) and WHO-5 (WHO, 1998) are validated questionnaires.";

// Worse is amber, never red.
const VERDICT_TONE = { better: "good", same: "neutral", worse: "watch" };
const verdictChip = (measure, direction) => ({
  tone: VERDICT_TONE[direction],
  label: direction === "same" ? "About the same" : measure.verdicts[direction],
});

// The API sends check-ins as moments and workload readings as YYYY-MM-DD days.
const asDate = (at) => (at.length === 10 ? fromISODate(at) : new Date(at));
const dayText = (at) => monthDay(toISODate(asDate(at)));
const weekdayName = (at) => asDate(at).toLocaleDateString("en-US", { weekday: "long" });
const DAY_MS = 24 * 60 * 60 * 1000;
const calendarDays = (from, to) => {
  const startOfDay = (at) => fromISODate(toISODate(asDate(at))).getTime();
  return Math.round((startOfDay(to) - startOfDay(from)) / DAY_MS);
};

// "Full week" from a 0 to 100 workload; `short` drops the "week".
const bandWord = (value) => BAND_LABEL[bandFor(Math.round(value))];
const shortBand = (value) => bandWord(value).replace(/ week$/, "");

function loadChange(before, after, { range, today }, direction) {
  if (range === "7d") {
    const end = after.at === today ? "today" : weekdayName(after.at);
    return `${shortBand(before.value)} ${weekdayName(before.at)} to ${shortBand(after.value).toLowerCase()} ${end}`;
  }
  if (bandWord(before.value) === bandWord(after.value)) {
    // A "Lighter" or "Heavier" chip next to "then and now" would contradict it, so show the numbers.
    if (direction === "same") return `${bandWord(after.value)} then and now`;
    return `${bandWord(after.value)}, ${Math.round(before.value)} to ${Math.round(after.value)}`;
  }
  if (range === "all") return `${shortBand(before.value)} to ${shortBand(after.value).toLowerCase()}`;
  return `${bandWord(before.value)} to ${bandWord(after.value).toLowerCase()}`;
}

// One "then and now" line. `comparison` is the API's for that measure; `context` is { range, today }
// (today as YYYY-MM-DD). `status` is the plain word shown where there is no better or worse to say.
export function summaryRow(measure, comparison, context) {
  const base = { key: measure.key, name: measure.name, hint: measure.hint, note: null, chip: null, status: null };
  const isLoad = measure.key === "load";
  const describe = (value) => (isLoad ? bandWord(value) : String(value));

  if (!comparison) {
    return { ...base, value: isLoad ? "No workload yet" : "No check-ins yet", status: "Not started" };
  }
  if (comparison.latestBefore) {
    const { value, at } = comparison.latestBefore;
    const { days } = RANGE_OPTIONS.find((option) => option.value === context.range);
    return {
      ...base,
      value: isLoad ? `No workload saved in these ${days} days` : `No check-in in these ${days} days`,
      note: `Last one: ${describe(value)} on ${dayText(at)}`,
      status: "Nothing to compare",
    };
  }
  if (comparison.only) {
    const { value, at } = comparison.only;
    return {
      ...base,
      value: isLoad ? bandWord(value) : `${value}, first check-in`,
      note: `Starting point set on ${dayText(at)}`,
      status: "First reading",
    };
  }

  const { before, after, direction } = comparison;
  const value = isLoad ? loadChange(before, after, context, direction) : `${before.value} to ${after.value}`;
  if (direction === "tooClose") {
    const gap = calendarDays(before.at, after.at);
    return { ...base, value, note: gap ? `Only ${plural(gap, "day")} apart` : "Taken the same day", status: "Too soon to say" };
  }
  return {
    ...base,
    value,
    note: before.fromBeforeRange ? `From ${dayText(before.at)}, before this range` : null,
    chip: verdictChip(measure, direction),
  };
}

export const summaryRows = (compare, context) => MEASURES.map((measure) => summaryRow(measure, compare[measure.key], context));

// The line under the three rows: what they rest on, or why there is no verdict yet. Null when there is
// nothing worth saying.
export function footnote({ pss, who, load }, today) {
  const checkins = [pss, who].filter(Boolean);
  if (!checkins.length) {
    return load ? "Workload comes from your tasks and classes, so it shows before any check-in." : null;
  }
  if (checkins.some((c) => c.direction === "tooClose")) {
    return "Two check-ins this close are too soon to read as a change. Both are shown, no verdict.";
  }
  if (checkins.some((c) => c.only)) {
    return "One check-in is a starting point. Do another in about a month (PSS-10) or two weeks (WHO-5) and the change shows here.";
  }
  const compared = checkins.filter((c) => c.before);
  if (!compared.length) return null;
  const first = compared.map((c) => c.before.at).sort((a, b) => asDate(a) - asDate(b))[0];
  const last = compared.map((c) => c.after.at).sort((a, b) => asDate(b) - asDate(a))[0];
  const based = `Based on your check-ins on ${dayText(first)} and ${dayText(last)}.`;
  if (!load?.before) return based;
  const end = load.after.at === today ? "today" : dayText(load.after.at);
  return `${based} Workload compares ${dayText(load.before.at)} with ${end}.`;
}

// With no check-in and no workload at all there is nothing to draw.
export const hasNoData = ({ compare }) => !compare.pss && !compare.who && !compare.load;

const UNITS = {
  day: {
    noun: "day",
    axis: (start) => fromISODate(start).toLocaleDateString("en-US", { weekday: "short" }),
    title: shortDate,
    now: "Today",
  },
  week: { noun: "week", axis: monthDay, title: (start) => `Week of ${monthDay(start)}`, now: "Now" },
  month: {
    noun: "month",
    axis: (start) => fromISODate(start).toLocaleDateString("en-US", { month: "short" }),
    title: (start) => fromISODate(start).toLocaleDateString("en-US", { month: "long", year: "numeric" }),
  },
};
export const unitNoun = (unit) => UNITS[unit].noun;

// One chart point per bucket. The newest one is the day, week or month still counting.
export function chartPoints(buckets, measure, unit) {
  const { axis, title, now } = UNITS[unit];
  const isLoad = measure.key === "load";
  return buckets.map((bucket, i) => {
    const value = bucket[measure.key];
    return {
      title: title(bucket.start),
      label: i === buckets.length - 1 && now ? now : axis(bucket.start),
      value,
      emptyText: isLoad ? "No workload saved" : "No check-in",
      details: isLoad ? [{ label: "Reading", value: value == null ? "None" : bandWord(value) }] : undefined,
    };
  });
}

// What stands where a chart would be when the range has nothing for it. Null when there is a line to draw.
export function emptyChartText(measure, { buckets, compare, range }) {
  if (buckets.some((bucket) => bucket[measure.key] !== null)) return null;
  if (measure.key === "load") return "No workload saved in this range. It fills in from your tasks and classes.";
  if (!compare[measure.key]) return "No check-ins in this range. Check in to start this line.";
  const { days } = RANGE_OPTIONS.find((option) => option.value === range);
  return `No ${measure.noun} check-in in the last ${days} days.`;
}

// The newest bucket's workload is drawn as "so far"; say so when it is there.
export const soFarNote = ({ buckets, unit }) => {
  if (buckets.at(-1)?.load == null) return null;
  const period = unit === "day" ? "today" : `this ${unitNoun(unit)}`;
  return `Dashed last segment and hollow marker: ${period} so far.`;
};

// "Every week" lines, newest first.
export function weekRows(buckets, unit) {
  return buckets
    .map((bucket, i) => {
      const current = i === buckets.length - 1;
      const scores = ["pss", "who"].filter((kind) => bucket[kind] !== null).map((kind) => resultWords(kind, bucket[kind]));
      const done = bucket.tasksDone ? `${plural(bucket.tasksDone, "task")} done` : "No tasks done";
      const suffix = current ? (bucket.tasksDone ? " so far" : " yet") : "";
      return {
        key: bucket.start,
        title: UNITS[unit].title(bucket.start),
        band: bucket.load === null ? null : { label: bandWord(bucket.load), tone: BAND_TONE[BAND_KEY[bandFor(bucket.load)]] },
        checkins: scores.join(" · ") || (current ? "No check-in yet" : "No check-in"),
        tasks: `${done}${suffix}`,
      };
    })
    .reverse();
}

// 'better', 'same' or 'worse' for a change (after minus before) under one of the API's rules.
const directionOf = (change, rule) => {
  if (Math.abs(change) < rule.step) return "same";
  return (rule.better === "lower" ? change < 0 : change > 0) ? "better" : "worse";
};

// The Monday card, from the 30-day report: last week's workload against the week before, and the check-ins
// taken since last week began, against the one before each. Null when there is nothing at all to say;
// `hasCheckins` false means "not enough to compare yet".
export function mondaySummary({ buckets, compare, rules }, today) {
  const [earlier, lastWeek] = [buckets.at(-3), buckets.at(-2)];
  if (!compare.pss && !compare.who && lastWeek.load === null && earlier.load === null) return null;

  const context = { range: "30d", today };
  const [pss, who, load] = MEASURES;
  const checkins = [pss, who]
    .filter(({ key }) => compare[key]?.before && toISODate(asDate(compare[key].after.at)) >= lastWeek.start)
    .map((measure) => {
      const { before, direction } = compare[measure.key];
      const row = summaryRow(measure, compare[measure.key], context);
      if (direction === "tooClose") return row;
      // The week before had no check-in: say which one it is compared with.
      const older = toISODate(asDate(before.at)) < earlier.start;
      return { ...row, note: older ? `Since ${dayText(before.at)}` : null };
    });

  const rows = [...checkins];
  if (earlier.load !== null && lastWeek.load !== null) {
    rows.unshift({
      key: load.key,
      name: load.name,
      value: loadChange({ value: earlier.load }, { value: lastWeek.load }, context),
      note: null,
      chip: verdictChip(load, directionOf(lastWeek.load - earlier.load, rules.load)),
      status: null,
    });
  }
  return { rows, hasCheckins: checkins.length > 0 };
}
