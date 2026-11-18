// Wealth over time: 5-95 and 25-75 percentile bands, the median, optional example paths, the goal.
// SVG; example paths are ONE <path> element with many subpaths, so 200 paths cost one DOM node.
import { memo, useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { MetricSet } from "../../contracts/types";
import { formatMoney } from "../lib/format";
import { SIMULATED, type Unit } from "../lib/explain";
import { linear, niceMax, niceTicks, useWidth } from "./scale";
import { t } from "../i18n";

type Band = MetricSet["yearlyBands"][number];

interface Props {
  bands: Band[];
  initialAmount: number;
  examplePaths?: number[][];
  showPaths: boolean;
  goal?: number;
  currency: string;
  title: string;
  /** What one path is called in the words around the chart. Default: simulated futures. */
  unit?: Unit;
}

export interface FanPoint {
  year: number;
  p5: number;
  p25: number;
  p50: number;
  p75: number;
  p95: number;
}

export function fanPoints(bands: Band[], initialAmount: number): FanPoint[] {
  const start: FanPoint = { year: 0, p5: initialAmount, p25: initialAmount, p50: initialAmount, p75: initialAmount, p95: initialAmount };
  return [start, ...bands.filter((b) => b.year > 0).map((b) => ({ ...b }))];
}

function PathsLayer({ d }: { d: string }) {
  return <path d={d} fill="none" stroke="var(--c-path)" strokeWidth={1} vectorEffect="non-scaling-stroke" />;
}
const MemoPaths = memo(PathsLayer);

export function FanChart({ bands, initialAmount, examplePaths, showPaths, goal, currency, title, unit = SIMULATED }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const clipId = `fan-clip-${useId().replace(/:/g, "")}`;
  const pts = useMemo(() => fanPoints(bands, initialAmount), [bands, initialAmount]);
  const horizon = pts[pts.length - 1]?.year ?? 1;

  const height = Math.round(Math.max(240, Math.min(380, width * 0.55)));
  const m = { top: 18, right: 14, bottom: 30, left: width < 480 ? 52 : 64 };
  const innerW = Math.max(10, width - m.left - m.right);
  const innerH = height - m.top - m.bottom;

  const yMaxData = Math.max(...pts.map((p) => p.p95), goal ? goal * 1.08 : 0, 1);
  const yMax = niceMax(yMaxData, 5);
  const x = linear(0, horizon, m.left, m.left + innerW);
  const y = linear(0, yMax, m.top + innerH, m.top);
  const yTicks = niceTicks(0, yMax, width < 480 ? 4 : 5);
  const xStep = horizon <= 10 ? (width < 480 ? 2 : 1) : horizon <= 25 ? 5 : 10;
  const xTicks = Array.from({ length: Math.floor(horizon / xStep) + 1 }, (_, i) => i * xStep);

  const area = (hi: keyof FanPoint, lo: keyof FanPoint) =>
    pts.map((p, i) => `${i ? "L" : "M"}${x(p.year).toFixed(1)},${y(p[hi]).toFixed(1)}`).join("") +
    [...pts]
      .reverse()
      .map((p) => `L${x(p.year).toFixed(1)},${y(p[lo]).toFixed(1)}`)
      .join("") +
    "Z";
  const median = pts.map((p, i) => `${i ? "L" : "M"}${x(p.year).toFixed(1)},${y(p.p50).toFixed(1)}`).join("");

  const pathsD = useMemo(() => {
    if (!examplePaths || examplePaths.length === 0) return "";
    const parts: string[] = [];
    for (const path of examplePaths) {
      // Accept either years 1..H or 0..H.
      const offset = path.length === horizon ? 1 : 0;
      let s = offset === 1 ? `M${x(0).toFixed(1)},${y(initialAmount).toFixed(1)}` : "";
      path.forEach((v, i) => {
        const yr = i + offset;
        s += `${s ? "L" : "M"}${x(yr).toFixed(1)},${y(Math.min(v, yMax * 1.5)).toFixed(1)}`;
      });
      parts.push(s);
    }
    return parts.join("");
  }, [examplePaths, width, yMax, horizon, initialAmount]);

  const fmt = (v: number) => formatMoney(v, currency, true);
  const activePt = active !== null ? pts[active] : undefined;

  const onPointer = (e: PointerEvent<SVGRectElement>) => {
    const rect = (e.currentTarget.ownerSVGElement ?? e.currentTarget).getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * width;
    const yr = Math.round(((px - m.left) / innerW) * horizon);
    setActive(Math.max(0, Math.min(pts.length - 1, yr)));
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const last = pts.length - 1;
    let next: number | null = null;
    if (e.key === "ArrowRight") next = Math.min(last, (active ?? -1) + 1);
    else if (e.key === "ArrowLeft") next = Math.max(0, (active ?? last + 1) - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else if (e.key === "Escape") return setActive(null);
    if (next !== null) {
      e.preventDefault();
      setActive(next);
    }
  };

  const end = pts[pts.length - 1];
  const summary = end
    ? t("{title}. After {years} years, the middle line (median) is at {p50}: half of the {units} end above it, half below. The middle half end between {p25} and {p75}, and 9 in 10 between {p5} and {p95}.", { title, years: horizon, units: t(unit.plural), p50: formatMoney(end.p50, currency), p25: formatMoney(end.p25, currency), p75: formatMoney(end.p75, currency), p5: formatMoney(end.p5, currency), p95: formatMoney(end.p95, currency) })
    : title;

  const tipLeft = activePt ? x(activePt.year) : 0;
  const tipOnLeft = tipLeft > width * 0.6;

  return (
    <figure className="chart" ref={ref}>
      <ul className="legend" aria-label={t("Chart key")}>
        <li>
          <span className="swatch" style={{ background: "var(--c-band-outer)" }} />{t("Light band: 9 in 10")}{" "}{unit.plural}{" "}{t("end inside it")}</li>
        <li>
          <span className="swatch" style={{ background: "var(--c-band-inner)" }} />{t("Dark band: the middle half")}</li>
        <li>
          <span className="swatch swatch-line" style={{ borderColor: "var(--c-median)" }} />{t("Middle line: half end above, half below")}</li>
        {showPaths && examplePaths && examplePaths.length > 0 && (
          <li>
            <span className="swatch swatch-line" style={{ borderColor: "var(--muted)", opacity: 0.6, borderTopWidth: 1 }} />
            {examplePaths.length}{" "}{t("example")}{" "}{unit.plural}{t(", one line each")}</li>
        )}
        {goal !== undefined && (
          <li>
            <span className="swatch swatch-dash" style={{ borderColor: "var(--c-goal)" }} />{t("Goal you entered")}</li>
        )}
      </ul>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        role="img"
        aria-label={summary}
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => setActive(null)}
        style={{ marginTop: 10 }}
      >
        <defs>
          <clipPath id={clipId}>
            <rect x={m.left} y={m.top - 2} width={innerW + 2} height={innerH + 2} />
          </clipPath>
        </defs>
        {yTicks.map((t) => (
          <g key={t}>
            <line className="grid-line" x1={m.left} x2={m.left + innerW} y1={y(t)} y2={y(t)} />
            <text className="tick" x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
              {fmt(t)}
            </text>
          </g>
        ))}
        {xTicks.map((tick) => (
          <text key={tick} className="tick" x={x(tick)} y={m.top + innerH + 20} textAnchor="middle">
            {tick === 0 ? t("Now") : t("{n}y", { n: tick })}
          </text>
        ))}
        <g clipPath={`url(#${clipId})`}>
          <path d={area("p95", "p5")} fill="var(--c-band-outer)" />
          <path d={area("p75", "p25")} fill="var(--c-band-inner)" />
          {showPaths && pathsD && <MemoPaths d={pathsD} />}
          <path d={median} fill="none" stroke="var(--c-median)" strokeWidth={2.25} strokeLinejoin="round" />
        </g>
        <line className="axis-line" x1={m.left} x2={m.left + innerW} y1={m.top + innerH} y2={m.top + innerH} />
        {goal !== undefined && goal <= yMax && (
          <g>
            <line x1={m.left} x2={m.left + innerW} y1={y(goal)} y2={y(goal)} stroke="var(--c-goal)" strokeWidth={2} strokeDasharray="6 4" />
            <text className="chart-label halo" x={m.left + 6} y={y(goal) - 7}>{t("Goal")}{" "}{fmt(goal)}
            </text>
          </g>
        )}
        {activePt && (
          <g pointerEvents="none">
            <line x1={x(activePt.year)} x2={x(activePt.year)} y1={m.top} y2={m.top + innerH} stroke="var(--ink-2)" strokeWidth={1} />
            <circle cx={x(activePt.year)} cy={y(activePt.p50)} r={4.5} fill="var(--c-median)" stroke="var(--surface)" strokeWidth={2} />
          </g>
        )}
        <rect
          x={m.left}
          y={m.top}
          width={innerW}
          height={innerH}
          fill="transparent"
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setActive(null)}
        />
      </svg>
      {activePt && (
        <div
          className="tooltip"
          style={{
            top: 40,
            left: tipOnLeft ? undefined : Math.min(tipLeft + 12, width - 170),
            right: tipOnLeft ? width - tipLeft + 12 : undefined,
          }}
        >
          <strong>{activePt.year === 0 ? t("Now") : `Year ${activePt.year}`}</strong>
          <table>
            <tbody>
              <tr>
                <td>{t("1 in 20 ends above")}</td>
                <td>{formatMoney(activePt.p95, currency)}</td>
              </tr>
              <tr>
                <td>{t("1 in 4 ends above")}</td>
                <td>{formatMoney(activePt.p75, currency)}</td>
              </tr>
              <tr>
                <td>{t("Middle line (median)")}</td>
                <td>{formatMoney(activePt.p50, currency)}</td>
              </tr>
              <tr>
                <td>{t("1 in 4 ends below")}</td>
                <td>{formatMoney(activePt.p25, currency)}</td>
              </tr>
              <tr>
                <td>{t("1 in 20 ends below")}</td>
                <td>{formatMoney(activePt.p5, currency)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <p className="visually-hidden" aria-live="polite">
        {activePt
          ? `${activePt.year === 0 ? t("Now") : `Year ${activePt.year}`}: middle line ${formatMoney(activePt.p50, currency)}, 9 in 10 ${unit.plural} between ${formatMoney(activePt.p5, currency)} and ${formatMoney(activePt.p95, currency)}.`
          : ""}
      </p>
      <p className="chart-summary">{summary}{" "}{t("Use the arrow keys on the chart to step through the years.")}</p>
      <details className="table-view">
        <summary>{t("Show the numbers as a table")}</summary>
        <div className="scroll-x">
          <table className="data-table">
            <caption className="visually-hidden">{title}{t(", by year")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("Year")}</th>
                <th scope="col">{t("1 in 20 ends below (5th percentile)")}</th>
                <th scope="col">{t("1 in 4 ends below (25th)")}</th>
                <th scope="col">{t("Middle line (median)")}</th>
                <th scope="col">{t("1 in 4 ends above (75th)")}</th>
                <th scope="col">{t("1 in 20 ends above (95th)")}</th>
              </tr>
            </thead>
            <tbody>
              {pts.map((p) => (
                <tr key={p.year}>
                  <th scope="row">{p.year === 0 ? t("Now") : p.year}</th>
                  <td>{formatMoney(p.p5, currency)}</td>
                  <td>{formatMoney(p.p25, currency)}</td>
                  <td>{formatMoney(p.p50, currency)}</td>
                  <td>{formatMoney(p.p75, currency)}</td>
                  <td>{formatMoney(p.p95, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
