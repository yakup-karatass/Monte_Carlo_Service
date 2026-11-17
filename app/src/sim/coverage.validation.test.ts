// @vitest-environment node
// V8 (methodology §6): 95% interval coverage of the SHIPPED statistics (metrics.ts / stats.ts)
// on the real wasm engine. One-asset lognormal with closed-form answers (V2), N = 10,000
// antithetic paths, 1,000 seeds. Slow (~1 min), so it runs only with VALIDATION_SLOW=1
// (scripts/validate.sh); with VALIDATION_OUT set it writes case-V8.json for the report.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Estimate, MetricSet } from "../contracts/types";
import * as pkg from "../engine-pkg/engine.js";
import { computeMetricSet } from "./metrics";
import { initWasmForTests } from "./wasmWorker.testutil";

const SEEDS = 1000;
const PATHS = 10_000;
const BATCH = 1000;
const [M, S, MONTHS, GOAL] = [0.005, 0.045, 60, 1.2];

/** Standard normal CDF (Abramowitz–Stegun 7.1.26 erf, |error| < 1.5e-7). */
function normCdf(x: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(x) / Math.SQRT2));
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-(x * x) / 2);
  return x >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

const sd = S * Math.sqrt(MONTHS);
const TRUTH = {
  terminalMean: Math.exp(MONTHS * (M + (S * S) / 2)),
  median: Math.exp(MONTHS * M),
  goalProbability: normCdf((MONTHS * M - Math.log(GOAL)) / sd),
  lossProbability: normCdf(-(MONTHS * M) / sd),
};

function spec(seed: number): string {
  return JSON.stringify({
    specVersion: "1", assets: ["a"],
    lognormal: { logMean: [M], logVol: [S], correlation: [[1]], antithetic: true },
    studentT: null, historical: null, realReturns: false, inflationMonthly: 0,
    portfolios: [{ id: "p", weights: [1] }], horizonYears: MONTHS / 12,
    initialAmount: 1, monthlyContribution: 0, contributionGrowth: 0, annualFee: 0, rebalancing: "monthly",
    goalAmount: GOAL, pathCount: PATHS, batchSize: BATCH, seed: String(seed),
  });
}

function runSeed(seed: number): MetricSet {
  const engine = new pkg.WasmEngine(spec(seed));
  const years = MONTHS / 12;
  const series = {
    paths: PATHS, years,
    terminal: new Float64Array(PATHS), yearly: new Float32Array(PATHS * years),
    maxDrawdown: new Float32Array(PATHS), flags: new Uint8Array(PATHS),
  };
  for (let b = 0; b < PATHS / BATCH; b++) {
    const batch = engine.run_batch("lognormal", 0, b);
    series.terminal.set(batch.take_terminal_wealth(), b * BATCH);
    series.yearly.set(batch.take_yearly_wealth(), b * BATCH * years);
    series.maxDrawdown.set(batch.take_max_drawdown(), b * BATCH);
    series.flags.set(batch.take_flags(), b * BATCH);
    batch.free();
  }
  engine.free();
  return computeMetricSet(series, { goalAmount: GOAL, totalContributed: 1, antithetic: true, final: true, stressTest: false });
}

const covers = (e: Estimate, truth: number) => e.ciLow <= truth && truth <= e.ciHigh;

describe.skipIf(process.env.VALIDATION_SLOW !== "1")("V8 interval coverage", () => {
  beforeAll(initWasmForTests);

  it("95% intervals cover the closed-form truth in about 95% of runs", () => {
    const hits = { terminalMean: 0, median: 0, goalProbability: 0, lossProbability: 0 };
    for (let seed = 0; seed < SEEDS; seed++) {
      const m = runSeed(70_000 + seed);
      if (covers(m.terminalMean, TRUTH.terminalMean)) hits.terminalMean++;
      if (covers(m.terminalQuantiles.p50, TRUTH.median)) hits.median++;
      if (covers(m.goalProbability!, TRUTH.goalProbability)) hits.goalProbability++;
      if (covers(m.lossProbability, TRUTH.lossProbability)) hits.lossProbability++;
    }
    const coverage = Object.fromEntries(Object.entries(hits).map(([k, v]) => [k, v / SEEDS])) as Record<keyof typeof hits, number>;
    const se = Math.sqrt((0.95 * 0.05) / SEEDS);
    const [low, high] = [0.95 - 4 * se, 0.95 + 4 * se];
    // The mean interval is exact asymptotically (two-sided check). The probability and quantile
    // intervals may be conservative (exact binomial ranks give no antithetic credit), so only
    // under-coverage fails them.
    const pass =
      coverage.terminalMean >= low && coverage.terminalMean <= high &&
      coverage.median >= low && coverage.goalProbability >= low && coverage.lossProbability >= low;
    const measured = Object.entries(coverage).map(([k, v]) => `${k} ${(100 * v).toFixed(1)}%`).join(", ");
    const out = process.env.VALIDATION_OUT;
    if (out) {
      writeFileSync(join(out, "case-V8.json"), JSON.stringify({
        id: "V8", name: "95% interval coverage of the shipped statistics (wasm engine)", category: "coverage",
        status: pass ? "pass" : "fail",
        tolerance: `coverage ≥ ${(100 * low).toFixed(1)}% (mean also ≤ ${(100 * high).toFixed(1)}%): 95% ± 4 binomial SE`,
        expected: "95%", measured,
        details: `${SEEDS} seeds × ${PATHS.toLocaleString("en")} antithetic paths, 1 asset, ${MONTHS} months, m = ${M}, σ = ${S}. ` +
          "Closed-form truths from V2. Median and probabilities may over-cover (conservative intervals).",
      }, null, 2));
    }
    expect(pass, measured).toBe(true);
  }, 600_000);
});
