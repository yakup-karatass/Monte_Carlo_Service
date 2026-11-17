import { useState } from "react";
import type { Estimate, MetricSet, ModelId, RunRequest, RunResult } from "../../contracts/types";
import { formatMoney, formatPct } from "../lib/format";
import { MODEL_NAMES, rangeText } from "../lib/wording";

type Criterion = "goal" | "worst5" | "drawdown" | "loss";

const CRITERIA: Record<Criterion, { label: string; pick: (m: MetricSet) => Estimate | undefined; higherFirst: boolean }> = {
  goal: { label: "Highest chance of reaching the goal", pick: (m) => m.goalProbability, higherFirst: true },
  worst5: { label: "Highest bad-case value (worst 5%)", pick: (m) => m.terminalQuantiles.p5, higherFirst: true },
  drawdown: { label: "Smallest typical fall along the way", pick: (m) => m.maxDrawdownQuantiles.p50, higherFirst: false },
  loss: { label: "Lowest chance of ending below what was paid in", pick: (m) => m.lossProbability, higherFirst: false },
};

export function rankPortfolios(request: RunRequest, result: RunResult, model: ModelId, criterion: Criterion) {
  const c = CRITERIA[criterion];
  const rows = request.portfolios
    .map((p, index) => ({ p, index, m: result.perPortfolio[p.id]?.[model] }))
    .filter((r): r is typeof r & { m: MetricSet } => !!r.m);
  return rows
    .map((r) => ({ ...r, e: c.pick(r.m) }))
    .sort((a, b) => {
      const av = a.e?.value ?? (c.higherFirst ? -Infinity : Infinity);
      const bv = b.e?.value ?? (c.higherFirst ? -Infinity : Infinity);
      return c.higherFirst ? bv - av : av - bv;
    });
}

export function Compare({ request, result, model, series }: { request: RunRequest; result: RunResult; model: ModelId; series: string[] }) {
  const hasGoal = request.goalAmount !== undefined;
  const [criterion, setCriterion] = useState<Criterion>(hasGoal ? "goal" : "worst5");
  const ranked = rankPortfolios(request, result, model, criterion);
  const currency = request.currency;
  const first = ranked[0]?.e;
  const second = ranked[1]?.e;
  const overlap = first && second && first.ciLow <= second.ciHigh && second.ciLow <= first.ciHigh;
  const options = (Object.keys(CRITERIA) as Criterion[]).filter((k) => k !== "goal" || hasGoal);

  return (
    <section className="section" aria-labelledby="compare-title">
      <div className="section-head">
        <div>
          <h2 id="compare-title">Portfolios side by side</h2>
          <p>Ordered by the measure you choose, under these assumptions and the {MODEL_NAMES[model].toLowerCase()}.</p>
        </div>
        <div className="field" style={{ minWidth: "min(100%, 300px)" }}>
          <label htmlFor="rank-by">Order by</label>
          <select id="rank-by" className="select" value={criterion} onChange={(e) => setCriterion(e.target.value as Criterion)}>
            {options.map((k) => (
              <option key={k} value={k}>
                {CRITERIA[k].label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="scroll-x">
        <table className="data-table compare-table">
          <caption className="visually-hidden">Portfolios ordered by {CRITERIA[criterion].label.toLowerCase()}</caption>
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col">Portfolio</th>
              {hasGoal && <th scope="col">Chance of reaching the goal</th>}
              <th scope="col">Bad case (worst 5%)</th>
              <th scope="col">Typical fall</th>
              <th scope="col">Ends below paid in</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((r, i) => (
              <tr key={r.p.id}>
                <td className="rank">{i + 1}</td>
                <th scope="row" style={{ textAlign: "left" }}>
                  <span className="series-dot" style={{ background: series[r.index] }} aria-hidden="true" />
                  {r.p.label}
                </th>
                {hasGoal && (
                  <td>
                    <span className="cell-main">{r.m.goalProbability ? formatPct(r.m.goalProbability.value) : "n/a"}</span>
                    {r.m.goalProbability && <span className="cell-sub">{rangeText(r.m.goalProbability)}</span>}
                  </td>
                )}
                <td>
                  <span className="cell-main">{formatMoney(r.m.terminalQuantiles.p5.value, currency)}</span>
                </td>
                <td>
                  <span className="cell-main">-{formatPct(r.m.maxDrawdownQuantiles.p50.value, 0)}</span>
                </td>
                <td>
                  <span className="cell-main">{formatPct(r.m.lossProbability.value)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>
        {overlap
          ? "The simulation ranges of the first two overlap on this measure, so the simulation cannot tell them apart. "
          : ""}
        A higher place on one measure often comes with a lower place on another. Which measure matters more is your call.
      </p>
    </section>
  );
}
