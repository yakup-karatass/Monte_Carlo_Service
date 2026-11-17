// One (model, portfolio)'s per-path summaries → the contract's MetricSet (methodology §5).
import type { Estimate, MetricSet, QuantileKey } from "../contracts/types";
import { FLAG_GOAL_REACHED, FLAG_RUINED } from "./engineSpec";
import {
  cvarLower,
  histogram,
  meanInterval,
  orderStatInterval,
  pairEffectiveSize,
  quantileSorted,
  wilsonInterval,
} from "./stats";

/** Per-path summaries of the merged prefix of batches (ADR-006 layout). */
export interface PathSeries {
  paths: number;
  years: number;
  terminal: Float64Array;
  /** Row-major paths × years. */
  yearly: Float32Array;
  maxDrawdown: Float32Array;
  flags: Uint8Array;
}

export interface MetricContext {
  goalAmount: number | undefined;
  totalContributed: number;
  antithetic: boolean;
  /** Interim results compute yearly bands from a subsample to stay fast (ADR-007). */
  final: boolean;
  /**
   * Historical replay (methodology §3.4): the paths are overlapping windows, not independent
   * draws, so values are plain shares/quantiles of the windows with no interval.
   */
  stressTest: boolean;
}

/** Method of every replay estimate: no interval, because the windows overlap. */
export const STRESS_TEST_METHOD = "none-overlapping-windows";

const EXAMPLE_PATHS = 200;
const HISTOGRAM_BINS = 40;
const INTERIM_BAND_SAMPLE = 20_000;
const QUANTILES: Array<[QuantileKey, number]> = [
  ["p5", 0.05],
  ["p25", 0.25],
  ["p50", 0.5],
  ["p75", 0.75],
  ["p95", 0.95],
];

export function computeMetricSet(s: PathSeries, ctx: MetricContext): MetricSet {
  const n = s.paths;
  const terminal = s.terminal.subarray(0, n);
  const sortedTerminal = Float64Array.from(terminal).sort();
  const sortedDrawdown = Float64Array.from(s.maxDrawdown.subarray(0, n)).sort();
  const suffix = ctx.antithetic ? "-pairs" : "";
  const effectiveSize = (indicator: (i: number) => boolean) =>
    ctx.antithetic ? pairEffectiveSize(indicator, n) : n;

  const share = (indicator: (i: number) => boolean): number => {
    let count = 0;
    for (let i = 0; i < n; i++) if (indicator(i)) count++;
    return count / n;
  };
  const probability = (indicator: (i: number) => boolean): Estimate =>
    ctx.stressTest
      ? pointEstimate(share(indicator))
      : wilsonInterval(share(indicator), effectiveSize(indicator), `wilson95${suffix}`);
  const quantile = (sorted: Float64Array, values: ArrayLike<number>, q: number): Estimate => {
    const x = quantileSorted(sorted, q);
    if (ctx.stressTest) return pointEstimate(x);
    return orderStatInterval(sorted, q, effectiveSize((i) => values[i]! <= x), `orderstat95${suffix}`);
  };

  const goal = ctx.goalAmount;
  const terminalQuantiles = Object.fromEntries(
    QUANTILES.map(([key, q]) => [key, quantile(sortedTerminal, terminal, q)]),
  ) as Record<QuantileKey, Estimate>;
  const tailCut = sortedTerminal[Math.max(0, Math.ceil(0.05 * n) - 1)]!;
  const terminalMean = meanInterval(terminal, ctx.antithetic);
  const cvar5 = cvarLower(sortedTerminal, 0.05, effectiveSize((i) => terminal[i]! <= tailCut));

  return {
    ...(ctx.stressTest ? { isStressTest: true, windows: n } : {}),
    goalProbability: goal === undefined ? undefined : probability((i) => (s.flags[i]! & FLAG_GOAL_REACHED) !== 0),
    lossProbability: probability((i) => terminal[i]! < ctx.totalContributed),
    terminalMean: ctx.stressTest ? pointEstimate(terminalMean.value) : terminalMean,
    terminalQuantiles,
    cvar5: ctx.stressTest ? pointEstimate(cvar5.value) : cvar5,
    yearlyBands: yearlyBands(s, ctx.final ? n : Math.min(n, INTERIM_BAND_SAMPLE)),
    maxDrawdownQuantiles: {
      p50: quantile(sortedDrawdown, s.maxDrawdown, 0.5),
      p95: quantile(sortedDrawdown, s.maxDrawdown, 0.95),
    },
    ruinProbability: probability((i) => (s.flags[i]! & FLAG_RUINED) !== 0),
    examplePaths: examplePaths(s),
    terminalHistogram: histogram(sortedTerminal, HISTOGRAM_BINS),
  };
}

function pointEstimate(value: number): Estimate {
  return { value, ciLow: value, ciHigh: value, method: STRESS_TEST_METHOD };
}

/** Quantiles of wealth at each year end, from `sample` evenly spaced paths. */
function yearlyBands(s: PathSeries, sample: number): MetricSet["yearlyBands"] {
  const stride = s.paths / sample;
  const column = new Float64Array(sample);
  return Array.from({ length: s.years }, (_, y) => {
    for (let j = 0; j < sample; j++) column[j] = s.yearly[Math.floor(j * stride) * s.years + y]!;
    column.sort();
    return {
      year: y + 1,
      p5: quantileSorted(column, 0.05),
      p25: quantileSorted(column, 0.25),
      p50: quantileSorted(column, 0.5),
      p75: quantileSorted(column, 0.75),
      p95: quantileSorted(column, 0.95),
    };
  });
}

/** The first paths' yearly wealth, years 1..H (same indexing as yearlyBands). */
function examplePaths(s: PathSeries): number[][] {
  const count = Math.min(EXAMPLE_PATHS, s.paths);
  return Array.from({ length: count }, (_, i) => Array.from(s.yearly.subarray(i * s.years, (i + 1) * s.years)));
}
