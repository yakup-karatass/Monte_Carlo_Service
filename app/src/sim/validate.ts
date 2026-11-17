// Synchronous RunRequest validation for the UI (SimulationApi.validate). Messages are user-facing.
// Checks that need loaded data (snapshot asset ids) happen later, in resolveData/buildSpec;
// the engine re-validates everything it receives (engine/src/spec_validation.rs).
import type { DataSource, ModelId, PortfolioSpec, RunRequest } from "../contracts/types";
import { isPositiveSemiDefinite } from "./linalg";

const KNOWN_MODELS: ReadonlySet<string> = new Set<ModelId>(["lognormal", "bootstrap", "studentT", "replay"]);
const MIN_PATHS = 1_000;
/** Matches the largest choice the wizard offers (ui/wizard/draft.ts PATH_COUNTS; SEC-06). */
export const MAX_PATHS = 200_000;
/**
 * Main-thread memory the run's result buffers may use (SEC-06). Every non-replay (model, portfolio)
 * pair keeps pathCount × (4·years + 13) bytes (sim/merger.ts). The wizard's largest run
 * (200k paths, 50 years, 3 sampling models, 3 portfolios) needs about 383 MB.
 */
export const MEMORY_BUDGET_BYTES = 512 * 1024 * 1024;
const MAX_ASSETS = 10;
const U64_MAX = 18446744073709551615n;
const WEIGHT_TOLERANCE = 1e-6;

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

export function validateRequest(r: RunRequest): string[] {
  const shape = checkShape(r);
  if (shape.length > 0) return shape;
  const errors: string[] = [];
  checkPlan(r, errors);
  checkPortfolios(r, errors);
  checkModels(r, errors);
  checkRunSize(r, errors);
  checkDataSource(r.data, errors);
  return errors;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Structural guard (SEC-08): a malformed request gets messages, never a TypeError. */
function checkShape(r: unknown): string[] {
  if (!isObject(r)) return ["The run request is missing or malformed."];
  const errors: string[] = [];
  if (!Array.isArray(r.portfolios) || r.portfolios.some((p) => !isObject(p) || !isObject(p.weights))) {
    errors.push("The run request has no valid list of portfolios.");
  }
  if (!Array.isArray(r.models) || r.models.some((m) => typeof m !== "string")) {
    errors.push("The run request has no valid list of models.");
  }
  const d = r.data;
  if (!isObject(d) || !["snapshot", "upload", "assumptions"].includes(d.kind as string)) {
    errors.push("The run request has no valid data source.");
  } else if (d.kind === "assumptions" && (!Array.isArray(d.assets) || d.assets.some((a) => !isObject(a)))) {
    errors.push("The run request's assumption assets are malformed.");
  }
  return errors;
}

/** Bytes of result buffers the run keeps on the main thread (see MEMORY_BUDGET_BYTES). */
export function estimateRunMemoryBytes(r: RunRequest): number {
  const sampled = new Set(r.models.filter((m) => m !== "replay")).size; // replay: one path per window
  return r.pathCount * (4 * r.horizonYears + 13) * sampled * r.portfolios.length;
}

function checkPlan(r: RunRequest, errors: string[]): void {
  if (r.template !== "goal" && r.template !== "compare") errors.push(`Unknown template "${String(r.template)}".`);
  if (!Number.isInteger(r.horizonYears) || r.horizonYears < 1 || r.horizonYears > 50) {
    errors.push("The horizon must be a whole number of years from 1 to 50.");
  }
  if (!isNum(r.initialAmount) || r.initialAmount < 0) errors.push("The initial amount must be zero or more.");
  if (!isNum(r.monthlyContribution)) errors.push("The monthly contribution must be a number.");
  if (isNum(r.initialAmount) && isNum(r.monthlyContribution) && r.initialAmount <= 0 && r.monthlyContribution <= 0) {
    errors.push("Enter a positive initial amount or a positive monthly contribution.");
  }
  const growth = r.contributionGrowth ?? 0;
  if (!isNum(growth) || growth < -0.5 || growth > 1) errors.push("Contribution growth must be between −50% and 100% a year.");
  if (r.goalAmount !== undefined && (!isNum(r.goalAmount) || r.goalAmount <= 0)) errors.push("The goal must be a positive amount.");
  if (r.template === "goal" && r.goalAmount === undefined) errors.push("The goal-based plan needs a goal amount.");
  if (!isNum(r.annualFee) || r.annualFee < 0 || r.annualFee > 0.1) errors.push("The annual fee must be between 0% and 10%.");
  if (r.inflationAnnual !== undefined && (!isNum(r.inflationAnnual) || r.inflationAnnual < -0.05 || r.inflationAnnual > 0.5)) {
    errors.push("Annual inflation must be between −5% and 50%.");
  }
  if (!["none", "monthly", "yearly"].includes(r.rebalancing)) errors.push(`Unknown rebalancing rule "${String(r.rebalancing)}".`);
}

function checkPortfolios(r: RunRequest, errors: string[]): void {
  const count = r.portfolios?.length ?? 0;
  if (r.template === "compare" && (count < 2 || count > 3)) errors.push("Portfolio comparison needs 2 to 3 portfolios.");
  if (r.template === "goal" && (count < 1 || count > 3)) errors.push("Enter 1 to 3 portfolios.");
  if (new Set(r.portfolios.map((p) => p.id)).size !== count) errors.push("Portfolio ids must be unique.");
  const knownAssets = r.data.kind === "assumptions" ? new Set(r.data.assets.map((a) => a.id)) : undefined;
  r.portfolios.forEach((p) => checkWeights(p, knownAssets, errors));
}

function checkWeights(p: PortfolioSpec, knownAssets: Set<string> | undefined, errors: string[]): void {
  const entries = Object.entries(p.weights ?? {});
  const name = p.label || p.id;
  if (entries.some(([, w]) => !isNum(w) || w < 0)) errors.push(`Portfolio "${name}": weights cannot be negative.`);
  const sum = entries.reduce((s, [, w]) => s + (isNum(w) ? w : 0), 0);
  if (Math.abs(sum - 1) > WEIGHT_TOLERANCE) errors.push(`Portfolio "${name}": weights must sum to 100% (now ${pct(sum)}).`);
  for (const [asset] of entries) {
    if (knownAssets && !knownAssets.has(asset)) errors.push(`Portfolio "${name}" uses unknown asset "${asset}".`);
  }
}

function checkModels(r: RunRequest, errors: string[]): void {
  if (!r.models || r.models.length === 0) errors.push("Choose at least one model.");
  const seen = new Set<string>();
  for (const m of r.models ?? []) {
    if (!KNOWN_MODELS.has(m)) errors.push(`Unknown model "${m}".`);
    if (seen.has(m)) errors.push(`Model "${m}" is listed twice.`);
    seen.add(m);
  }
  if (r.models?.includes("bootstrap") && r.data.kind === "assumptions") {
    errors.push("The bootstrap model needs historical data: choose a bundled snapshot or upload a CSV.");
  }
  if (r.models?.includes("replay") && r.data.kind === "assumptions") {
    errors.push("Historical replay needs historical data: choose a bundled snapshot or upload a CSV.");
  }
}

function checkRunSize(r: RunRequest, errors: string[]): void {
  if (!Number.isInteger(r.pathCount) || r.pathCount < MIN_PATHS || r.pathCount > MAX_PATHS) {
    errors.push(`The path count must be a whole number from ${MIN_PATHS.toLocaleString("en")} to ${MAX_PATHS.toLocaleString("en")}.`);
  } else if (r.pathCount % 2 !== 0) {
    errors.push("The path count must be even (paths are simulated in antithetic pairs).");
  } else if (Number.isInteger(r.horizonYears) && r.horizonYears >= 1 && r.horizonYears <= 50) {
    const mb = estimateRunMemoryBytes(r) / 2 ** 20;
    if (mb > MEMORY_BUDGET_BYTES / 2 ** 20) {
      errors.push(
        `This run would need about ${Math.round(mb)} MB of memory (limit ${MEMORY_BUDGET_BYTES / 2 ** 20} MB). ` +
          "Use fewer paths, models or portfolios.",
      );
    }
  }
  if (r.seed !== undefined && !(/^\d{1,20}$/.test(r.seed) && BigInt(r.seed) <= U64_MAX)) {
    errors.push("The seed must be a whole number from 0 to 18446744073709551615.");
  }
}

function checkDataSource(d: DataSource, errors: string[]): void {
  if (d.kind === "snapshot") {
    if (!d.snapshotId) errors.push("Choose a data snapshot.");
    return;
  }
  if (d.kind === "upload") {
    if (!/^[0-9a-f]{64}$/.test(d.checksumSha256 ?? "")) errors.push("The uploaded file reference is invalid; upload it again.");
    return;
  }
  const k = d.assets.length;
  if (k < 1 || k > MAX_ASSETS) errors.push(`Enter 1 to ${MAX_ASSETS} assets.`);
  if (new Set(d.assets.map((a) => a.id)).size !== k) errors.push("Asset ids must be unique.");
  for (const a of d.assets) {
    if (!isNum(a.expectedAnnualReturn) || a.expectedAnnualReturn <= -0.5 || a.expectedAnnualReturn > 0.5) {
      errors.push(`"${a.label || a.id}": expected annual return must be between −50% and 50%.`);
    }
    if (!isNum(a.annualVolatility) || a.annualVolatility < 0 || a.annualVolatility > 1) {
      errors.push(`"${a.label || a.id}": annual volatility must be between 0% and 100%.`);
    }
  }
  checkCorrelation(d.correlation, k, errors);
}

function checkCorrelation(c: number[][], k: number, errors: string[]): void {
  if (!Array.isArray(c) || c.length !== k || c.some((row) => !Array.isArray(row) || row.length !== k)) {
    errors.push(`The correlation matrix must be ${k}×${k}.`);
    return;
  }
  for (let i = 0; i < k; i++) {
    if (c[i]![i] !== 1) {
      errors.push("The correlation matrix must have ones on the diagonal.");
      return;
    }
    for (let j = 0; j < k; j++) {
      const v = c[i]![j]!;
      if (!isNum(v) || v < -1 || v > 1 || Math.abs(v - c[j]![i]!) > 1e-9) {
        errors.push("The correlation matrix must be symmetric with values between −1 and 1.");
        return;
      }
    }
  }
  if (!isPositiveSemiDefinite(c)) {
    errors.push("These correlations are not a valid correlation matrix (they contradict each other); adjust them.");
  }
}
