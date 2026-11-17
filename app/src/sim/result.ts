// Assembles the contract's RunResult from per-(portfolio, model) metrics.
import type { MetricSet, ModelId, RunResult } from "../contracts/types";

export type PerPortfolio = RunResult["perPortfolio"];

/**
 * Range of the headline metric across models, per portfolio (methodology §5.5). Stress-test
 * results (historical replay) are left out: a share of overlapping windows is not a probability.
 */
export function modelAgreement(perPortfolio: PerPortfolio, hasGoal: boolean): RunResult["modelAgreement"] {
  const metric = hasGoal ? "goalProbability" : "lossProbability";
  const out: RunResult["modelAgreement"] = {};
  for (const [portfolioId, byModel] of Object.entries(perPortfolio)) {
    const values = Object.values(byModel)
      .filter((m): m is MetricSet => m !== undefined && !m.isStressTest)
      .map((m) => m[metric]?.value)
      .filter((v): v is number => v !== undefined);
    if (values.length > 0) out[portfolioId] = { metric, min: Math.min(...values), max: Math.max(...values) };
  }
  return out;
}

export interface ResultInput {
  status: RunResult["status"];
  pathsDone: number;
  pathsTotal: number;
  metrics: Array<{ portfolioId: string; model: ModelId; metrics: MetricSet }>;
  portfolioIds: string[];
  hasGoal: boolean;
  totalContributed: number;
  bootstrapBlockLength?: RunResult["bootstrapBlockLength"] | undefined;
  studentTDegreesOfFreedom?: number | undefined;
  replayWindows?: number | undefined;
  warnings: string[];
  provenance: RunResult["provenance"];
}

export function assembleRunResult(input: ResultInput): RunResult {
  const perPortfolio: PerPortfolio = Object.fromEntries(input.portfolioIds.map((id) => [id, {}]));
  for (const { portfolioId, model, metrics } of input.metrics) perPortfolio[portfolioId]![model] = metrics;
  return {
    status: input.status,
    pathsDone: input.pathsDone,
    pathsTotal: input.pathsTotal,
    perPortfolio,
    modelAgreement: modelAgreement(perPortfolio, input.hasGoal),
    totalContributed: input.totalContributed,
    ...(input.bootstrapBlockLength ? { bootstrapBlockLength: input.bootstrapBlockLength } : {}),
    ...(input.studentTDegreesOfFreedom !== undefined ? { studentTDegreesOfFreedom: input.studentTDegreesOfFreedom } : {}),
    ...(input.replayWindows !== undefined ? { replayWindows: input.replayWindows } : {}),
    warnings: input.warnings,
    provenance: input.provenance,
  };
}
