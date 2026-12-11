import ChartFrame from "./ChartFrame";
import { areaPath, linePath, niceMax, runsOf, slotCenter, slotWidth, valueY } from "./chartScale";

// Each series has its own mark, so the two never rely on colour alone: stress is a solid line with round
// markers, wellbeing a dashed line with square ones.
const SERIES = {
  accent: { square: false, dashed: false },
  good: { square: true, dashed: true },
  violet: { square: false, dashed: false },
};
const MIN_SLOT_FOR_MARKERS = 14;

function Marker({ x, y, square, open, active }) {
  const className = `chart__dot ${open ? "chart__dot--open" : ""}`;
  const size = active ? 5 : 4;
  return square
    ? <rect className={className} x={x - size} y={y - size} width={size * 2} height={size * 2} rx="1.5" />
    : <circle className={className} cx={x} cy={y} r={size} />;
}

// A line over time (Figma 42-CH-1). A null value is a gap: the line stops there and starts again after,
// never joining across nothing, unless `connectGaps` says the readings are only taken now and then. One
// y-axis, fixed by `max` when the measure has a known top (PSS-10 40, WHO-5 100). `partialLast` draws the
// final stretch dashed and its marker open, for a day or week that is still counting.
export default function TrendChart({
  points,
  label,
  seriesLabel,
  max,
  tone = "accent",
  height = 170,
  xLabels = true,
  area = false,
  partialLast = false,
  connectGaps = false,
  emptyText,
  format,
  onPick,
}) {
  const { square, dashed } = SERIES[tone];
  const top = max ?? niceMax(Math.max(0, ...points.map((point) => point.value ?? 0)));

  return (
    <ChartFrame
      label={label}
      points={points}
      seriesLabel={seriesLabel}
      tone={tone}
      max={top}
      height={height}
      xLabels={xLabels}
      emptyText={emptyText}
      format={format}
      onPick={onPick}
    >
      {({ box, active }) => {
        const coords = points.map((point, i) => (point.value == null
          ? null
          : { x: slotCenter(i, points.length, box), y: valueY(point.value, top, box), index: i }));
        const last = coords.at(-1);
        const finished = partialLast ? [...coords.slice(0, -1), null] : coords;
        const lastStretch = partialLast && last && coords.at(-2) ? [coords.at(-2), last] : [];
        const runs = (list) => runsOf(list, { bridge: connectGaps });
        const joined = new Set(runs(coords).filter((run) => run.length > 1).flat());
        const crowded = slotWidth(points.length, box) < MIN_SLOT_FOR_MARKERS;
        const shown = coords.filter((coord) => coord && (!crowded || !joined.has(coord) || coord === last || coord.index === active));

        return (
          <g key={points.length}>
            {area && runs(coords).map((run) => <path key={run[0].index} className="chart__area" d={areaPath(run, box.bottom)} />)}
            {runs(finished).map((run) => (
              <path
                key={run[0].index}
                className={`chart__line ${dashed ? "chart__line--dashed" : "chart__line--draw"}`}
                d={linePath(run)}
                pathLength={dashed ? undefined : 1}
              />
            ))}
            {lastStretch.length > 0 && <path className="chart__line chart__line--partial" d={linePath(lastStretch)} />}
            {shown.map((coord) => (
              <Marker
                key={coord.index}
                x={coord.x}
                y={coord.y}
                square={square}
                open={partialLast && coord === last}
                active={coord.index === active}
              />
            ))}
          </g>
        );
      }}
    </ChartFrame>
  );
}
