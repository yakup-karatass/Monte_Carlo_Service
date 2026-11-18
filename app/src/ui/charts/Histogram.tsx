// Distribution of ending wealth. Bars below the goal (the shortfall region) use the second hue
// and are named in the legend and in a direct label, so color is never the only cue.
import { useMemo, useState, type KeyboardEvent } from "react";
import { formatInt, formatMoney, formatPct } from "../lib/format";
import { SIMULATED, type Unit } from "../lib/explain";
import { barPath, linear, niceMax, niceTicks, useWidth } from "./scale";
import { t } from "../i18n";

interface Props {
  binEdges: number[];
  counts: number[];
  goal?: number;
  currency: string;
  title: string;
  /** What one outcome is called in the words around the chart. Default: simulated futures. */
  unit?: Unit;
}

export function shortfallShare(binEdges: number[], counts: number[], goal: number): number {
  let below = 0;
  let total = 0;
  counts.forEach((c, i) => {
    total += c;
    const lo = binEdges[i]!;
    const hi = binEdges[i + 1]!;
    if (hi <= goal) below += c;
    else if (lo < goal) below += (c * (goal - lo)) / (hi - lo);
  });
  return total > 0 ? below / total : 0;
}

export function Histogram({ binEdges, counts, goal, currency, title, unit = SIMULATED }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const total = useMemo(() => counts.reduce((s, c) => s + c, 0), [counts]);

  const height = Math.round(Math.max(220, Math.min(320, width * 0.46)));
  const m = { top: 26, right: 14, bottom: 30, left: 14 };
  const innerW = Math.max(10, width - m.left - m.right);
  const innerH = height - m.top - m.bottom;
  const lo = binEdges[0] ?? 0;
  const hi = binEdges[binEdges.length - 1] ?? 1;
  const maxCount = Math.max(1, ...counts);
  const x = linear(lo, hi, m.left, m.left + innerW);
  const y = linear(0, niceMax(maxCount, 4), m.top + innerH, m.top);
  const xTicks = niceTicks(lo, hi, width < 480 ? 3 : 5).filter((t) => t >= lo && t <= hi);
  const gap = counts.length > 80 ? 1 : 2;

  const isShort = (i: number) => {
    if (goal === undefined) return false;
    const mid = (binEdges[i]! + binEdges[i + 1]!) / 2;
    return mid < goal;
  };
  const shortShare = goal !== undefined ? shortfallShare(binEdges, counts, goal) : 0;

  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const last = counts.length - 1;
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

  const fmt = (v: number) => formatMoney(v, currency, true);
  const peak = counts.indexOf(maxCount);
  const summary =
    t("{title}. The most common ending values are around {value}.", { title, value: formatMoney(((binEdges[peak] ?? 0) + (binEdges[peak + 1] ?? 0)) / 2, currency) }) +
    (goal !== undefined ? " " + t("About {pct} of the {units} end below the goal of {goal}.", { pct: formatPct(shortShare, 0), units: t(unit.plural), goal: formatMoney(goal, currency) }) : "");

  const activeBin =
    active !== null
      ? { lo: binEdges[active]!, hi: binEdges[active + 1]!, count: counts[active]!, short: isShort(active) }
      : null;
  const activeX = active !== null ? x((binEdges[active]! + binEdges[active + 1]!) / 2) : 0;

  return (
    <figure className="chart" ref={ref}>
      <ul className="legend" aria-label={t("Chart key")}>
        <li>
          <span className="swatch" style={{ background: "var(--c-bar)" }} />
          {goal !== undefined ? t("Bars: {units} that reach the goal", { units: t(unit.plural) }) : t("Bars: how many {units} end at each value", { units: t(unit.plural) })}
        </li>
        {goal !== undefined && (
          <>
            <li>
              <span className="swatch" style={{ background: "var(--c-short)" }} />
              {unit.plural[0]!.toUpperCase() + unit.plural.slice(1)}{" "}{t("that end below the goal")}</li>
            <li>
              <span className="swatch swatch-dash" style={{ borderColor: "var(--c-goal)" }} />{t("Goal you entered")}</li>
          </>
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
        onPointerLeave={() => setActive(null)}
        style={{ marginTop: 10 }}
      >
        {counts.map((c, i) => {
          const x0 = x(binEdges[i]!) + gap / 2;
          const x1 = x(binEdges[i + 1]!) - gap / 2;
          const yTop = y(c);
          return (
            <g key={i} onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)}>
              <rect x={x0 - gap / 2} y={m.top} width={x1 - x0 + gap} height={innerH} fill="transparent" />
              <path
                d={barPath(x0, yTop, Math.max(0.5, x1 - x0), m.top + innerH - yTop, 3)}
                fill={isShort(i) ? "var(--c-short)" : "var(--c-bar)"}
                opacity={active === null || active === i ? 1 : 0.55}
              />
            </g>
          );
        })}
        <line className="axis-line" x1={m.left} x2={m.left + innerW} y1={m.top + innerH} y2={m.top + innerH} />
        {xTicks.map((t) => (
          <text key={t} className="tick" x={x(t)} y={m.top + innerH + 20} textAnchor="middle">
            {fmt(t)}
          </text>
        ))}
        {goal !== undefined && goal >= lo && goal <= hi && (
          <g pointerEvents="none">
            <line x1={x(goal)} x2={x(goal)} y1={m.top - 6} y2={m.top + innerH} stroke="var(--c-goal)" strokeWidth={2} strokeDasharray="6 4" />
            <text
              className="chart-label halo"
              x={x(goal) + (x(goal) > width * 0.6 ? -6 : 6)}
              y={m.top - 10}
              textAnchor={x(goal) > width * 0.6 ? "end" : "start"}
            >
              {formatPct(shortShare, 0)}{" "}{t("below goal")}</text>
          </g>
        )}
      </svg>
      {activeBin && (
        <div
          className="tooltip"
          style={{
            top: 44,
            left: activeX > width * 0.6 ? undefined : Math.min(activeX + 10, width - 170),
            right: activeX > width * 0.6 ? width - activeX + 10 : undefined,
          }}
        >
          <strong>
            {fmt(activeBin.lo)}{" "}{t("to")}{" "}{fmt(activeBin.hi)}
          </strong>
          {formatInt(activeBin.count)} {unit.plural} ({formatPct(total > 0 ? activeBin.count / total : 0, 1)})
          {goal !== undefined && <div>{activeBin.short ? t("Below the goal") : t("At or above the goal")}</div>}
        </div>
      )}
      <p className="visually-hidden" aria-live="polite">
        {activeBin
          ? `${formatMoney(activeBin.lo, currency)} to ${formatMoney(activeBin.hi, currency)}: ${formatInt(activeBin.count)} ${unit.plural}.`
          : ""}
      </p>
      <p className="chart-summary">
        {summary}{" "}{t("Use the arrow keys on the chart to step through the bars.")}</p>
      <details className="table-view">
        <summary>{t("Show the numbers as a table")}</summary>
        <div className="scroll-x">
          <table className="data-table">
            <caption className="visually-hidden">{title}</caption>
            <thead>
              <tr>
                <th scope="col">{t("Ending value")}</th>
                <th scope="col">{t("How many")}</th>
                <th scope="col">{t("Share")}</th>
              </tr>
            </thead>
            <tbody>
              {counts.map((c, i) => (
                <tr key={i}>
                  <th scope="row">
                    {formatMoney(binEdges[i]!, currency)}{" "}{t("to")}{" "}{formatMoney(binEdges[i + 1]!, currency)}
                  </th>
                  <td>{formatInt(c)}</td>
                  <td>{formatPct(total > 0 ? c / total : 0, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
