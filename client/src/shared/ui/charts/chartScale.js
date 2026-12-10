// Pure geometry for the inline-SVG charts: where the plot sits, nice y scales, x positions, and
// line paths that break wherever a value is missing. No React in here, so it is unit tested.

const PAD = Object.freeze({ left: 30, right: 8, top: 8 });
const X_LABEL_SPACE = 26;
const MIN_MAX = 4;
const NICE_STEPS = [1, 2, 4, 6, 8, 10];
const MAX_BAR_WIDTH = 28;

// The plot area inside a chart of the given size. The left strip holds the y labels; the bottom
// strip holds the x labels unless `xLabels` is false (the chart above a shared x-axis has none).
export function plotBox(width, height, { xLabels = true } = {}) {
    const left = PAD.left;
    const right = Math.max(left, width - PAD.right);
    const top = PAD.top;
    const bottom = Math.max(top, height - (xLabels ? X_LABEL_SPACE : PAD.top));
    return { left, right, top, bottom, width: right - left, height: bottom - top };
}

// The smallest "round" top for the y axis that holds `value` (4, 6, 8, 10, 20, 40, 60, ...), so the
// middle tick is a whole number too.
export function niceMax(value, floor = MIN_MAX) {
    if (!(value > floor)) return floor;
    const magnitude = 10 ** Math.floor(Math.log10(value));
    return NICE_STEPS.map((step) => step * magnitude).find((candidate) => candidate >= value);
}

export const yTicks = (max) => [0, max / 2, max];

// The y position of a value; anything above `max` is held at the top.
export const valueY = (value, max, box) => box.bottom - (Math.min(value, max) / max) * box.height;

// Points and bars share the same slots, so a line chart and a bar chart over the same weeks line up.
export const slotWidth = (count, box) => box.width / Math.max(count, 1);
export const slotCenter = (index, count, box) => box.left + (index + 0.5) * slotWidth(count, box);
export const barWidth = (count, box) => Math.min(slotWidth(count, box) * 0.62, MAX_BAR_WIDTH);

// Which slot a pointer at `x` is over, or -1 when there is nothing to point at.
export function slotAt(x, count, box) {
    if (count < 1) return -1;
    const index = Math.floor((x - box.left) / slotWidth(count, box));
    return Math.min(Math.max(index, 0), count - 1);
}

// Runs of neighbours that all have a position: a missing one (null) ends the run, so the line has
// a gap there and never crosses nothing. `bridge` is for readings that are only taken now and then
// (check-ins): everything there is becomes one run, joined across the gaps.
export function runsOf(points, { bridge = false } = {}) {
    if (bridge) {
        const present = points.filter(Boolean);
        return present.length ? [present] : [];
    }
    const runs = [];
    let current = [];
    for (const point of points) {
        if (point) {
            current.push(point);
        } else if (current.length) {
            runs.push(current);
            current = [];
        }
    }
    if (current.length) runs.push(current);
    return runs;
}

const round = (n) => Math.round(n * 100) / 100;

// "M x y L x y ..." through a run. Fewer than 2 points have no line to draw.
export const linePath = (run) => (run.length < 2 ? '' : run.map((p, i) => `${i ? 'L' : 'M'}${round(p.x)} ${round(p.y)}`).join(' '));

// The same run closed down to the baseline, for the soft fill under a line.
export const areaPath = (run, baseline) => (run.length < 2
    ? ''
    : `${linePath(run)} L${round(run.at(-1).x)} ${round(baseline)} L${round(run[0].x)} ${round(baseline)} Z`);

// A bar with only its top corners rounded, standing on the baseline.
export function barPath(x, y, width, height, radius = 3) {
    const r = Math.min(radius, height, width / 2);
    return `M${round(x)} ${round(y + height)} V${round(y + r)} Q${round(x)} ${round(y)} ${round(x + r)} ${round(y)} H${round(x + width - r)} Q${round(x + width)} ${round(y)} ${round(x + width)} ${round(y + r)} V${round(y + height)} Z`;
}

// The slots that get an x label: the last one always, then every `step`th going back, far enough
// apart that two labels never touch.
export function labelSlots(count, slot, minGap = 64) {
    if (count < 1) return [];
    const step = Math.max(1, Math.ceil(minGap / Math.max(slot, 1)));
    const slots = [];
    for (let i = count - 1; i >= 0; i -= step) slots.push(i);
    return slots.reverse();
}
