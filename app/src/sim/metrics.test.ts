// @vitest-environment node
import { describe, expect, it } from "vitest";
import { computeMetricSet, type PathSeries } from "./metrics";

const FLAG_GOAL = 1;
const FLAG_RUINED = 2;

/** N paths over `years`; path i ends at wealth i + 1, every year equal to year·(i+1)/years. */
function series(n: number, years: number, goal?: number): PathSeries {
  const terminal = Float64Array.from({ length: n }, (_, i) => i + 1);
  const yearly = new Float32Array(n * years);
  for (let i = 0; i < n; i++) for (let y = 0; y < years; y++) yearly[i * years + y] = ((y + 1) * (i + 1)) / years;
  const flags = Uint8Array.from(terminal, (w) => (goal !== undefined && w >= goal ? FLAG_GOAL : 0) | (w <= 10 ? FLAG_RUINED : 0));
  const maxDrawdown = Float32Array.from({ length: n }, (_, i) => (i % 100) / 100);
  return { paths: n, years, terminal, yearly, maxDrawdown, flags };
}

describe("computeMetricSet", () => {
  const context = { goalAmount: 751, totalContributed: 500.5, antithetic: false, final: true, stressTest: false };

  it("computes probabilities from flags and the total contributed", () => {
    const m = computeMetricSet(series(1000, 5, 751), context);
    expect(m.goalProbability?.value).toBeCloseTo(0.25, 12);
    expect(m.goalProbability?.method).toBe("wilson95");
    expect(m.lossProbability.value).toBeCloseTo(0.5, 12); // wealth 1..500 < 500.5
    expect(m.ruinProbability.value).toBeCloseTo(0.01, 12);
  });

  it("omits the goal probability when there is no goal", () => {
    const m = computeMetricSet(series(1000, 5), { ...context, goalAmount: undefined });
    expect(m.goalProbability).toBeUndefined();
  });

  it("reports terminal quantiles, mean and CVaR with intervals around the value", () => {
    const m = computeMetricSet(series(1000, 5, 751), context);
    expect(m.terminalQuantiles.p50.value).toBeCloseTo(500.5, 9);
    expect(m.terminalQuantiles.p5.ciLow).toBeLessThanOrEqual(m.terminalQuantiles.p5.value);
    expect(m.terminalQuantiles.p95.ciHigh).toBeGreaterThanOrEqual(m.terminalQuantiles.p95.value);
    expect(m.terminalMean.value).toBeCloseTo(500.5, 9);
    expect(m.cvar5.value).toBeCloseTo(25.5, 9); // mean of 1..50
  });

  it("has one yearly band per year 1..H, ordered p5 ≤ … ≤ p95", () => {
    const m = computeMetricSet(series(1000, 5, 751), context);
    expect(m.yearlyBands.map((b) => b.year)).toEqual([1, 2, 3, 4, 5]);
    const last = m.yearlyBands[4]!;
    expect(last.p50).toBeCloseTo(500.5, 3);
    expect(last.p5).toBeLessThan(last.p25);
    expect(last.p75).toBeLessThan(last.p95);
  });

  it("returns at most 200 example paths of yearly values", () => {
    const m = computeMetricSet(series(1000, 5, 751), context);
    expect(m.examplePaths).toHaveLength(200);
    expect(m.examplePaths[0]).toHaveLength(5);
    expect(m.examplePaths[3]![4]).toBeCloseTo(4, 5);
  });

  it("reports drawdown quantiles and a histogram covering every path", () => {
    const m = computeMetricSet(series(1000, 5, 751), context);
    expect(m.maxDrawdownQuantiles.p50.value).toBeCloseTo(0.495, 6);
    expect(m.terminalHistogram.counts.reduce((a, b) => a + b, 0)).toBe(1000);
  });

  it("labels antithetic intervals", () => {
    const m = computeMetricSet(series(1000, 5, 751), { ...context, antithetic: true });
    expect(m.terminalMean.method).toBe("mean95-pairs");
    expect(m.goalProbability?.method).toBe("wilson95-pairs");
    expect(m.terminalQuantiles.p50.method).toBe("orderstat95-pairs");
  });

  it("gives interim bands from a subsample that stay close to the full-sample bands", () => {
    const s = series(50_000, 3);
    const full = computeMetricSet(s, { ...context, final: true }).yearlyBands[2]!;
    const interim = computeMetricSet(s, { ...context, final: false }).yearlyBands[2]!;
    expect(Math.abs(interim.p50 - full.p50) / full.p50).toBeLessThan(0.01);
  });
  it("reports replay windows as a stress test: shares and quantiles without intervals", () => {
    const m = computeMetricSet(series(300, 5, 151), { ...context, goalAmount: 151, stressTest: true });
    expect(m.isStressTest).toBe(true);
    expect(m.windows).toBe(300);
    const estimates = [m.goalProbability!, m.lossProbability, m.terminalMean, m.cvar5, m.ruinProbability,
      ...Object.values(m.terminalQuantiles), ...Object.values(m.maxDrawdownQuantiles)];
    for (const e of estimates) {
      expect(e.method).toBe("none-overlapping-windows");
      expect([e.ciLow, e.ciHigh]).toEqual([e.value, e.value]);
    }
    expect(m.goalProbability!.value).toBeCloseTo(0.5, 12);
    expect(m.terminalQuantiles.p50.value).toBeCloseTo(150.5, 9);
  });

  it("does not mark sampled models as stress tests", () => {
    const m = computeMetricSet(series(1000, 5, 751), context);
    expect(m.isStressTest).toBeUndefined();
    expect(m.windows).toBeUndefined();
  });
});
