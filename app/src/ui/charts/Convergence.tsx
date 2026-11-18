// Error vs. number of paths on log-log axes, one small chart per validation case (backlog A6).
// Dots: measured error. Solid line: the standard error the theory expects at that N. Dashed line:
// the ideal slope of -1/2 ("4 times the paths, half the error"), anchored at the first standard
// error. Identity is never colour-only: the legend names each mark and a table view holds the numbers.
import { useState } from "react";
import { formatInt } from "../lib/format";
import { logLogSlope } from "../lib/validationReport";
import { useWidth } from "./scale";
import { t } from "../i18n";

interface Point {
  n: number;
  absError: number;
  standardError: number;
}

interface Props {
  label: string;
  points: Point[];
  fittedSlope?: number;
}

const sci = (v: number) => (v === 0 ? "0" : v >= 0.01 && v < 1000 ? String(Number(v.toPrecision(2))) : v.toExponential(1));

function decades(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) out.push(10 ** e);
  return out;
}

export function ConvergenceChart({ label, points, fittedSlope }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>(420);
  const [active, setActive] = useState<number | null>(null);
  const slope = fittedSlope ?? logLogSlope(points);
  const height = 220;
  const m = { top: 14, right: 14, bottom: 34, left: 56 };
  const innerW = Math.max(10, width - m.left - m.right);
  const innerH = height - m.top - m.bottom;

  const ns = points.map((p) => p.n);
  const ys = points.flatMap((p) => [p.standardError, ...(p.absError > 0 ? [p.absError] : [])]);
  const xLo = Math.min(...ns);
  const xHi = Math.max(...ns);
  const yLo = Math.min(...ys) / 2;
  const yHi = Math.max(...ys) * 2;
  const lx = (n: number) => m.left + ((Math.log10(n) - Math.log10(xLo)) / Math.max(1e-9, Math.log10(xHi) - Math.log10(xLo))) * innerW;
  const ly = (v: number) =>
    m.top + innerH - ((Math.log10(Math.max(v, yLo)) - Math.log10(yLo)) / Math.max(1e-9, Math.log10(yHi) - Math.log10(yLo))) * innerH;
  const first = points[0]!;
  const ref0 = first.standardError;
  const refAt = (n: number) => ref0 * Math.sqrt(first.n / n);
  const seLine = points.map((p, i) => `${i ? "L" : "M"}${lx(p.n).toFixed(1)},${ly(p.standardError).toFixed(1)}`).join("");
  const xTicks = decades(xLo, xHi).filter((t) => t >= xLo * 0.999 && t <= xHi * 1.001);
  const yTicks = decades(yLo, yHi).filter((t) => t >= yLo && t <= yHi);

  const slopeText = slope !== undefined ? t("fitted slope {slope} (ideal -0.50)", { slope: slope.toFixed(2) }) : t("slope not available");
  const summary = t("{label}: error against number of paths on log-log axes, {n} points from {lo} to {hi} paths, {slope}.", { label, n: points.length, lo: formatInt(xLo), hi: formatInt(xHi), slope: slopeText });
  const a = active !== null ? points[active] : undefined;

  return (
    <figure className="chart" ref={ref} style={{ margin: 0 }}>
      <figcaption>
        <strong>{label}</strong>
        <span className="small muted"> {slopeText}</span>
      </figcaption>
      <ul className="legend" aria-label={t("Chart key")} style={{ marginTop: 6 }}>
        <li>
          <span className="swatch" style={{ background: "var(--s1)", borderRadius: "50%" }} />{t("Measured error")}</li>
        <li>
          <span className="swatch swatch-line" style={{ borderColor: "var(--c-median)" }} />{t("Expected error (standard error)")}</li>
        <li>
          <span className="swatch swatch-dash" style={{ borderColor: "var(--muted)" }} />{t("Ideal slope -1/2")}</li>
      </ul>
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={summary} style={{ marginTop: 6 }}>
        {yTicks.map((t) => (
          <g key={`y${t}`}>
            <line className="grid-line" x1={m.left} x2={m.left + innerW} y1={ly(t)} y2={ly(t)} />
            <text className="tick" x={m.left - 8} y={ly(t)} dy="0.32em" textAnchor="end">
              {sci(t)}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={`x${t}`} className="tick" x={lx(t)} y={m.top + innerH + 18} textAnchor="middle">
            {t >= 1000 ? `${formatInt(t / 1000)}k` : formatInt(t)}
          </text>
        ))}
        <text className="tick" x={m.left + innerW} y={height - 2} textAnchor="end">{t("paths (log scale)")}</text>
        <line className="axis-line" x1={m.left} x2={m.left + innerW} y1={m.top + innerH} y2={m.top + innerH} />
        <line
          x1={lx(xLo)}
          y1={ly(refAt(xLo))}
          x2={lx(xHi)}
          y2={ly(refAt(xHi))}
          stroke="var(--muted)"
          strokeWidth={1.5}
          strokeDasharray="5 4"
        />
        <path d={seLine} fill="none" stroke="var(--c-median)" strokeWidth={2} />
        {points.map((p, i) => (
          <g key={p.n} onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)}>
            <circle cx={lx(p.n)} cy={ly(p.absError)} r={12} fill="transparent" />
            <circle cx={lx(p.n)} cy={ly(p.absError)} r={active === i ? 6 : 4.5} fill="var(--s1)" stroke="var(--surface)" strokeWidth={2} />
          </g>
        ))}
      </svg>
      {a && (
        <div className="tooltip" style={{ top: 70, left: Math.min(lx(a.n) + 10, width - 190) }}>
          <strong>{formatInt(a.n)}{" "}{t("paths")}</strong>
          <div>{t("Measured error")}{" "}{sci(a.absError)}</div>
          <div>{t("Standard error")}{" "}{sci(a.standardError)}</div>
        </div>
      )}
      <details className="table-view">
        <summary>{t("Show the numbers as a table")}</summary>
        <div className="scroll-x">
          <table className="data-table">
            <caption className="visually-hidden">{label}</caption>
            <thead>
              <tr>
                <th scope="col">{t("Paths")}</th>
                <th scope="col">{t("Measured error")}</th>
                <th scope="col">{t("Standard error")}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.n}>
                  <th scope="row">{formatInt(p.n)}</th>
                  <td>{sci(p.absError)}</td>
                  <td>{sci(p.standardError)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
