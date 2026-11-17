// A 0–100% strip with one labelled row per estimate: a dot for the value and a whisker for its
// simulation range. Used for model agreement.
import type { Estimate } from "../../contracts/types";
import { formatPct } from "../lib/format";
import { useWidth } from "./scale";

export interface StripRow {
  key: string;
  label: string;
  /** Shown instead of the label on narrow screens. */
  short?: string;
  estimate: Estimate;
  color: string;
}

export function ProbabilityStrip({ rows, label }: { rows: StripRow[]; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>(480);
  const rowH = 30;
  const labelW = width < 420 ? 84 : 140;
  const m = { left: labelW + 10, right: 14, top: 6, bottom: 24 };
  const innerW = Math.max(10, width - m.left - m.right);
  const height = m.top + rows.length * rowH + m.bottom;
  const x = (p: number) => m.left + p * innerW;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <div className="chart" ref={ref}>
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid-line" x1={x(t)} x2={x(t)} y1={m.top} y2={height - m.bottom} />
            <text className="tick" x={x(t)} y={height - 6} textAnchor={t === 0 ? "start" : t === 1 ? "end" : "middle"}>
              {formatPct(t, 0)}
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const cy = m.top + i * rowH + rowH / 2;
          return (
            <g key={r.key}>
              <text className="tick" x={0} y={cy} dy="0.32em" style={{ fill: "var(--ink-2)" }}>
                {width < 420 ? (r.short ?? r.label.split(" ")[0]) : r.label}
              </text>
              <line x1={x(r.estimate.ciLow)} x2={x(r.estimate.ciHigh)} y1={cy} y2={cy} stroke={r.color} strokeWidth={3} strokeLinecap="round" />
              <circle cx={x(r.estimate.value)} cy={cy} r={6} fill={r.color} stroke="var(--surface)" strokeWidth={2} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
