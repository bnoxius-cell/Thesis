import { useRef, useState } from "react";
import useElementWidth from "@/shared/hooks/useElementWidth";
import { labelSlots, plotBox, slotAt, slotCenter, slotWidth, valueY, yTicks } from "./chartScale";
import "./charts.css";

const TIP_HALF_WIDTH = 72;
const KEY_MOVES = {
  ArrowLeft: (i) => i - 1,
  ArrowRight: (i) => i + 1,
  Home: () => 0,
  End: () => Infinity,
};

// What every chart shares: the measured SVG with its axes, a vertical rule and tooltip that follow the pointer
// (or the arrow keys), and the same numbers as a visually hidden table. The marks go in as `children`.
//   points      one per slot: { title, label, value|null, emptyText?, details?: [{ label, value }] }. `title` heads the tooltip
//               and the table row, `label` is the short x label (left out where it would be crowded)
//   label       names the whole chart for a screen reader
//   seriesLabel names `value`; `emptyText` stands in where it is null; `format` shows a number
//   max         the top of the y axis; xLabels false is for the upper chart of two sharing an x-axis
//   onPick      optional (index) => void, called on a click or tap on a slot, and Enter or Space on the active one
//   children    ({ box, active }) => the SVG marks
export default function ChartFrame({
  label,
  points,
  seriesLabel,
  tone = "accent",
  max,
  height,
  xLabels = true,
  emptyText = "No data",
  format = String,
  onPick,
  children,
}) {
  const frame = useRef(null);
  const width = useElementWidth(frame);
  const [active, setActive] = useState(null);
  const count = points.length;
  const box = plotBox(width, height, { xLabels });
  const valueText = (point) => (point.value == null ? point.emptyText ?? emptyText : format(point.value));
  const detailLabels = (points[0]?.details ?? []).map((detail) => detail.label);

  const slotUnder = (event) => slotAt(event.clientX - frame.current.getBoundingClientRect().left, count, box);
  const pointAt = (event) => {
    const slot = slotUnder(event);
    setActive(slot < 0 ? null : slot);
  };
  const pick = (event) => {
    const slot = slotUnder(event);
    if (slot >= 0) onPick(slot);
  };
  const onKeyDown = (event) => {
    if (event.key === "Escape") return setActive(null);
    if (onPick && active !== null && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      return onPick(active);
    }
    const move = KEY_MOVES[event.key];
    if (!move || count === 0) return undefined;
    event.preventDefault();
    return setActive(Math.min(Math.max(move(active ?? count), 0), count - 1));
  };

  const tipPoint = active === null ? null : points[active];
  const tipX = active === null ? 0 : Math.min(Math.max(slotCenter(active, count, box), TIP_HALF_WIDTH), width - TIP_HALF_WIDTH);

  return (
    <div className={`chart chart--${tone}`}>
      <div
        ref={frame}
        className="chart__frame"
        role="img"
        aria-label={label}
        tabIndex={0}
        style={{ height }}
        data-active={active === null ? undefined : ""}
        onPointerMove={pointAt}
        onPointerDown={pointAt}
        onPointerLeave={() => setActive(null)}
        onClick={onPick && pick}
        data-pick={onPick ? "" : undefined}
        onKeyDown={onKeyDown}
        onFocus={(event) => event.target.matches(":focus-visible") && setActive(count - 1)}
        onBlur={() => setActive(null)}
      >
        {width > 0 && (
          <svg className="chart__svg" width={width} height={height} aria-hidden="true">
            {yTicks(max).map((tick) => {
              const y = valueY(tick, max, box);
              return (
                <g key={tick}>
                  <line className="chart__grid" x1={box.left} x2={box.right} y1={y} y2={y} />
                  <text className="chart__text" x={box.left - 8} y={y} dy="0.32em" textAnchor="end">{tick}</text>
                </g>
              );
            })}
            {xLabels && labelSlots(count, slotWidth(count, box)).map((i) => {
              const x = slotCenter(i, count, box);
              const atEdge = x > width - 24;
              return (
                <text
                  key={i}
                  className={`chart__text ${i === count - 1 ? "chart__text--now" : ""}`}
                  x={atEdge ? width : x}
                  y={box.bottom + 8}
                  textAnchor={atEdge ? "end" : "middle"}
                  dominantBaseline="hanging"
                >
                  {points[i].label}
                </text>
              );
            })}
            {active !== null && (
              <line className="chart__rule" x1={slotCenter(active, count, box)} x2={slotCenter(active, count, box)} y1={box.top} y2={box.bottom} />
            )}
            {children({ box, active })}
          </svg>
        )}
        {tipPoint && (
          <div className="chart__tip" style={{ left: tipX }} aria-hidden="true">
            <p className="chart__tip-title">{tipPoint.title}</p>
            <p className="chart__tip-row">
              <span>{seriesLabel}</span>
              <strong>{valueText(tipPoint)}</strong>
            </p>
            {(tipPoint.details ?? []).map((detail) => (
              <p key={detail.label} className="chart__tip-row">
                <span>{detail.label}</span>
                <strong>{detail.value}</strong>
              </p>
            ))}
          </div>
        )}
      </div>
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">{seriesLabel}</th>
              {detailLabels.map((detail) => <th key={detail} scope="col">{detail}</th>)}
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.title}>
                <th scope="row">{point.title}</th>
                <td>{valueText(point)}</td>
                {(point.details ?? []).map((detail) => <td key={detail.label}>{detail.value}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
