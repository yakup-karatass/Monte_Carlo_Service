// TypeScript mirror of the Rust EngineSpec (engine/src/spec.rs, documented in engine/README.md).
// Keep the two in lockstep; the engine rejects unknown fields.
import type { ModelId } from "../contracts/types";

export const SPEC_VERSION = "1";
/** Paths per batch (DEVELOPMENT_PLAN §4). */
export const BATCH_SIZE = 1000;

/** Bits of the engine's per-path `flags` array (architectural_design §7.2). */
export const FLAG_GOAL_REACHED = 1;
export const FLAG_RUINED = 2;

/** Stable model codes used in the engine's seed mixing; never reorder. */
export const MODEL_CODES: Record<ModelId, number> = { lognormal: 0, bootstrap: 1, studentT: 2, replay: 3 };

/** Student-t degrees of freedom (methodology §3.3; fixed, see buildSpec.ts). */
export const STUDENT_T_DEGREES_OF_FREEDOM = 5;

/** Parameters of the lognormal model (monthly log returns). */
export interface ParametricSpec {
  logMean: number[];
  logVol: number[];
  correlation: number[][];
  antithetic: boolean;
  /** Historical months used to estimate the mean; enables per-path mean uncertainty. */
  meanEstimationMonths?: number;
}

export interface EngineSpec {
  specVersion: string;
  assets: string[];
  lognormal: ParametricSpec | null;
  /** Same parameters plus ν; covariance kept equal to the lognormal's (methodology §3.3). */
  studentT: (ParametricSpec & { degreesOfFreedom: number }) | null;
  /** Used by the bootstrap and by historical replay. */
  historical: {
    /** Monthly nominal simple returns, [month][asset]. */
    returns: number[][];
    inflation: number[] | null;
    /** null = automatic (Politis–White with the Patton–Politis–White correction). */
    blockLength: number | null;
  } | null;
  realReturns: boolean;
  inflationMonthly: number;
  portfolios: Array<{ id: string; weights: number[] }>;
  horizonYears: number;
  initialAmount: number;
  monthlyContribution: number;
  contributionGrowth: number;
  annualFee: number;
  rebalancing: "none" | "monthly" | "yearly";
  goalAmount: number | null;
  pathCount: number;
  batchSize: number;
  /** Decimal u64 string. */
  seed: string;
}

/** What a worker reports after loading a spec (Rust `EngineInfo`). */
export interface EngineInfo {
  engineVersion: string;
  specVersion: string;
  batchCount: number;
  totalContributed: number;
  blockLength: number | null;
  blockLengthMethod: "automatic" | "fixed" | "fallback" | null;
  /** Historical windows of the horizon's length (replay paths); 0 if none. */
  replayWindows: number;
  historyMonths: number;
  degreesOfFreedom: number | null;
}

/** Replay paths: one per overlapping historical window, M − 12·H + 1 (engine ReplayModel::windows). */
export function replayWindows(spec: EngineSpec): number {
  const months = spec.historical?.returns.length ?? 0;
  return Math.max(0, months - 12 * spec.horizonYears + 1);
}

/** Paths of one (model, portfolio). */
export function pathsFor(spec: EngineSpec, model: ModelId): number {
  return model === "replay" ? replayWindows(spec) : spec.pathCount;
}
