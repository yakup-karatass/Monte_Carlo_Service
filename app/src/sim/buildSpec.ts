// RunRequest + resolved data + seed → EngineSpec (DEVELOPMENT_PLAN §4 conventions).
// The Student-t model uses the lognormal parameters plus a fixed ν; bootstrap and replay share `historical`.
//
// Inflation (when inflationAdjusted, the run is in real terms):
// - bootstrap: each month's returns are deflated by the same month's inflation from the data,
//   or by a constant monthly rate if the data has no inflation series;
// - lognormal: log returns are reduced by ln(1 + monthly inflation), where the monthly rate is
//   the data's geometric-mean inflation, or inflationAnnual converted to monthly.
import type { RunRequest } from "../contracts/types";
import { annualToMonthlyRate, arithmeticToMonthlyLog, estimateLogParams, geometricMeanRate, type LogParams } from "./convert";
import { BATCH_SIZE, replayWindows, SPEC_VERSION, STUDENT_T_DEGREES_OF_FREEDOM, type EngineSpec } from "./engineSpec";
import type { ResolvedData } from "./resolveData";

/** Used when a real-terms run has neither an inflation series nor inflationAnnual. */
const DEFAULT_INFLATION_ANNUAL = 0.02;

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

export function buildEngineSpec(r: RunRequest, data: ResolvedData, seed: string): { spec: EngineSpec; warnings: string[] } {
  const warnings: string[] = [];
  const usesLognormal = r.models.includes("lognormal");
  const usesStudentT = r.models.includes("studentT");
  const usesHistory = r.models.includes("bootstrap") || r.models.includes("replay");
  const parametric = usesLognormal || usesStudentT
    ? {
        ...lognormalParams(data, warnings),
        antithetic: true,
        ...(data.kind === "history" ? { meanEstimationMonths: data.returns.length } : {}),
      }
    : null;
  const spec: EngineSpec = {
    specVersion: SPEC_VERSION,
    assets: data.assetIds,
    lognormal: usesLognormal ? parametric : null,
    studentT: usesStudentT && parametric ? { ...parametric, degreesOfFreedom: STUDENT_T_DEGREES_OF_FREEDOM } : null,
    historical:
      usesHistory && data.kind === "history"
        ? { returns: data.returns, inflation: r.inflationAdjusted ? (data.inflation ?? null) : null, blockLength: null }
        : null,
    realReturns: r.inflationAdjusted,
    inflationMonthly: r.inflationAdjusted ? monthlyInflation(r, data, warnings) : 0,
    portfolios: r.portfolios.map((p) => ({ id: p.id, weights: weightVector(p.weights, data.assetIds, p.label || p.id) })),
    horizonYears: r.horizonYears,
    initialAmount: r.initialAmount,
    monthlyContribution: r.monthlyContribution,
    contributionGrowth: r.contributionGrowth ?? 0,
    annualFee: r.annualFee,
    rebalancing: r.rebalancing,
    goalAmount: r.goalAmount ?? null,
    pathCount: r.pathCount,
    batchSize: BATCH_SIZE,
    seed,
  };
  if (usesStudentT) warnings.push(STUDENT_T_NOTE);
  if (r.models.includes("replay") && data.kind === "history") warnings.push(replayNote(spec, data.label));
  warnings.push(...dataCaveats(data, spec.portfolios));
  return { spec, warnings };
}

const STUDENT_T_NOTE =
  `Student-t model: ${STUDENT_T_DEGREES_OF_FREEDOM} degrees of freedom (fat tails), same means, volatilities and ` +
  "correlations as the lognormal model. ν is fixed, not estimated: a few decades of monthly data hold too few " +
  "extreme months, and kurtosis estimates at ν ≈ 5 are very unstable.";

/** Replay is a stress test over overlapping windows; it is skipped (by RunState) when there are none. */
function replayNote(spec: EngineSpec, label: string): string {
  const windows = replayWindows(spec);
  const months = spec.historical!.returns.length;
  if (windows === 0) {
    return (
      `Historical replay was not run: ${label} covers ${Math.floor(months / 12)} years (${months} months), ` +
      `shorter than the ${spec.horizonYears}-year horizon.`
    );
  }
  return (
    `Historical replay: ${windows} overlapping ${spec.horizonYears}-year windows of ${label}, one per start month. ` +
    "Neighbouring windows share almost all their months, so the shares are a stress test of past sequences, " +
    "not probabilities, and have no confidence intervals."
  );
}

/** The data's own caveats (SnapshotAsset.caveats) for every asset a portfolio actually holds. */
function dataCaveats(data: ResolvedData, portfolios: EngineSpec["portfolios"]): string[] {
  if (data.kind !== "history" || !data.caveats) return [];
  const held = data.assetIds.filter((_, j) => portfolios.some((p) => (p.weights[j] ?? 0) > 0));
  return held.flatMap((id) => {
    const c = data.caveats![id];
    return c ? c.caveats.map((text) => `${c.label}: ${text}`) : [];
  });
}

function lognormalParams(data: ResolvedData, warnings: string[]): LogParams {
  if (data.kind === "assumptions") {
    const converted = data.assets.map((a) => arithmeticToMonthlyLog(a.expectedAnnualReturn, a.annualVolatility));
    return { logMean: converted.map((c) => c.logMean), logVol: converted.map((c) => c.logVol), correlation: data.correlation };
  }
  warnings.push(
    `Lognormal parameters are estimated from ${data.label} (${data.period.start} to ${data.period.end}); ` +
      "past averages are uncertain and are not covered by the intervals.",
  );
  return estimateLogParams(data.returns);
}

function monthlyInflation(r: RunRequest, data: ResolvedData, warnings: string[]): number {
  if (data.kind === "history" && data.inflation) {
    const monthly = geometricMeanRate(data.inflation);
    if (r.models.includes("lognormal")) {
      warnings.push(
        `Lognormal model: inflation is taken out at the data's average rate (${pct((1 + monthly) ** 12 - 1)} a year), ` +
          "not month by month, so the link between inflation and returns is not modelled.",
      );
    }
    return monthly;
  }
  const annual = r.inflationAnnual ?? DEFAULT_INFLATION_ANNUAL;
  if (r.inflationAnnual === undefined) {
    warnings.push(`No inflation rate was given; ${pct(DEFAULT_INFLATION_ANNUAL)} a year is assumed for real values.`);
  }
  if (data.kind === "history") {
    warnings.push(`${data.label} has no inflation series; a constant ${pct(annual)} a year is used to deflate returns.`);
  }
  return annualToMonthlyRate(annual);
}

function weightVector(weights: Record<string, number>, assetIds: string[], portfolio: string): number[] {
  const unknown = Object.keys(weights).filter((id) => !assetIds.includes(id));
  if (unknown.length > 0) {
    throw new Error(`Portfolio "${portfolio}" uses assets the data does not contain: ${unknown.join(", ")}.`);
  }
  return assetIds.map((id) => weights[id] ?? 0);
}
