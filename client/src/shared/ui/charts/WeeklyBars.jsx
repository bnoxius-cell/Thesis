import ChartFrame from "./ChartFrame";
import { barPath, barWidth, niceMax, slotCenter, valueY } from "./chartScale";

const SO_FAR_STUB = 2;

// Counts per week as bars (Figma 42-CH-1), with 3px rounded tops standing on one baseline. With `partialLast`
// the final bar is the week in progress: soft fill, dashed outline, and it keeps a small stub at zero so the
// week is still visible.
export default function WeeklyBars({ points, label, seriesLabel, max, height = 170, partialLast = true, emptyText, format }) {
  const top = max ?? niceMax(Math.max(0, ...points.map((point) => point.value ?? 0)));

  return (
    <ChartFrame label={label} points={points} seriesLabel={seriesLabel} max={top} height={height} emptyText={emptyText} format={format}>
      {({ box, active }) => (
        <g key={points.length}>
          {points.map((point, i) => {
            if (point.value == null) return null;
            const partial = partialLast && i === points.length - 1;
            const barHeight = Math.max(box.bottom - valueY(point.value, top, box), partial ? SO_FAR_STUB : 0);
            if (barHeight === 0) return null;
            const width = barWidth(points.length, box);
            return (
              <path
                key={point.title}
                className={`chart__bar ${partial ? "chart__bar--partial" : ""} ${i === active ? "chart__bar--active" : ""}`}
                style={{ "--slot": i }}
                d={barPath(slotCenter(i, points.length, box) - width / 2, box.bottom - barHeight, width, barHeight)}
              />
            );
          })}
        </g>
      )}
    </ChartFrame>
  );
}
