// SHARED CONTRACT between the frontend, backend (simulation) and database (data) layers.
// Source of truth: docs/architectural_design.md §7. The UI, simulation and data layers all code
// against these interfaces; change them deliberately and update every implementation together.

export type AssetId = string;
/** Iteration 2 adds "studentT" (correlated fat tails, methodology §3.3) and "replay" (historical sequence stress test, §3.4). */
export type ModelId = "lognormal" | "bootstrap" | "studentT" | "replay";
export type TemplateId = "goal" | "compare";

/* ---------- Inputs ---------- */

export interface AssumptionAsset {
  id: AssetId;
  label: string;
  /** Expected ARITHMETIC annual return, decimal (0.06 = 6%). Nominal. */
  expectedAnnualReturn: number;
  /** Annual volatility (standard deviation of annual returns), decimal. */
  annualVolatility: number;
  /** Free text: where the user got the number (link or note). */
  source?: string;
}

export type DataSource =
  | { kind: "snapshot"; snapshotId: string }
  | { kind: "upload"; fileName: string; checksumSha256: string } // parsed in-browser only
  | {
      kind: "assumptions";
      assets: AssumptionAsset[];
      /** Correlation matrix, same order as `assets`. Symmetric, ones on the diagonal. */
      correlation: number[][];
    };

export interface PortfolioSpec {
  id: string;
  label: string;
  /** Weights per asset id; must sum to 1 (±1e-6). */
  weights: Record<AssetId, number>;
}

export interface RunRequest {
  template: TemplateId;
  /** ISO 4217 code, display only (ADR-017). */
  currency: string;
  /** 1..50 */
  horizonYears: number;
  initialAmount: number;
  /** Positive = contribution, negative = withdrawal, per month. */
  monthlyContribution: number;
  /** Yearly increase of the monthly contribution, decimal. Default 0. */
  contributionGrowth?: number;
  /** Goal in today's money if inflationAdjusted, else nominal. */
  goalAmount?: number;
  /** If true, simulate real (inflation-adjusted) values. */
  inflationAdjusted: boolean;
  /** Annual inflation used when the data source has no inflation series (assumptions). Decimal. */
  inflationAnnual?: number;
  /** Annual fee, decimal (0.002 = 0.2%). */
  annualFee: number;
  rebalancing: "none" | "monthly" | "yearly";
  portfolios: PortfolioSpec[];
  /** Models to run. "bootstrap" requires a snapshot or upload source. */
  models: ModelId[];
  /** Default 100_000. */
  pathCount: number;
  /** Decimal string of a u64. Random if omitted. */
  seed?: string;
  data: DataSource;
}

/* ---------- Outputs ---------- */

export interface Estimate {
  value: number;
  ciLow: number;
  ciHigh: number;
  /** e.g. "wilson95", "orderstat95", "mean95" */
  method: string;
}

export type QuantileKey = "p5" | "p25" | "p50" | "p75" | "p95";

export interface MetricSet {
  /** True for "replay": results come from overlapping historical windows, so they are a stress test, not independent probabilities (methodology §3.4). */
  isStressTest?: boolean;
  /** For "replay": number of historical windows used (replaces the path count). */
  windows?: number;
  goalProbability?: Estimate;
  /** Share of paths ending below the total amount contributed (initial + contributions). */
  lossProbability: Estimate;
  terminalMean: Estimate;
  terminalQuantiles: Record<QuantileKey, Estimate>;
  /** Mean of the worst 5% of terminal values. */
  cvar5: Estimate;
  /** One entry per year 1..horizonYears. */
  yearlyBands: Array<{ year: number; p5: number; p25: number; p50: number; p75: number; p95: number }>;
  maxDrawdownQuantiles: Record<"p50" | "p95", Estimate>;
  /** Share of paths that hit zero (withdrawals). */
  ruinProbability: Estimate;
  /** Up to 200 example paths, yearly wealth values, for display. */
  examplePaths: number[][];
  /** Histogram of terminal wealth for charts. */
  terminalHistogram: { binEdges: number[]; counts: number[] };
}

export interface RunResult {
  status: "interim" | "final" | "cancelled";
  /** Paths merged so far, summed over every (model, portfolio) pair. */
  pathsDone: number;
  /**
   * Work units of the whole run, summed over every (model, portfolio) pair: pathCount for each
   * sampling model, plus `replayWindows` for historical replay (one path per window). Not pathCount.
   */
  pathsTotal: number;
  /** perPortfolio[portfolioId][modelId] */
  perPortfolio: Record<string, Partial<Record<ModelId, MetricSet>>>;
  /**
   * Range of goalProbability (or lossProbability if no goal) across models, per portfolio.
   * Stress tests (MetricSet.isStressTest, i.e. historical replay) are excluded: a share of
   * overlapping windows is not a probability.
   */
  modelAgreement: Record<string, { metric: "goalProbability" | "lossProbability"; min: number; max: number }>;
  /** Total amount contributed (initial + all contributions), in the run's units. */
  totalContributed: number;
  /** Mean block length of the stationary bootstrap (methodology §3.2); absent if the bootstrap was not run. */
  bootstrapBlockLength?: { months: number; method: "automatic" | "fallback" | "fixed" };
  /** Degrees of freedom ν of the Student-t model; present only if "studentT" was run (iteration 2). */
  studentTDegreesOfFreedom?: number;
  /** Overlapping historical windows of the horizon's length used by "replay"; present only if replay was run. */
  replayWindows?: number;
  warnings: string[];
  provenance: {
    engineVersion: string;
    specVersion: string;
    data: DataSource;
    seed: string;
    pathCount: number;
    fingerprint: string; // SHA-256 hex, ADR-011
    createdAt: string; // ISO
    elapsedMs: number;
    workers: number;
    /** Iteration 3 (CORE-3): true when mean returns are re-drawn per path from their estimation error. */
    parameterUncertainty?: boolean;
  };
}

/* ---------- Simulation API (backend implements in app/src/sim/index.ts) ---------- */

export interface SimulationApi {
  /** Runs the simulation; calls onUpdate with interim results (every ~10%) and the final result. */
  run(request: RunRequest, onUpdate: (result: RunResult) => void, signal?: AbortSignal): Promise<RunResult>;
  engineVersion(): Promise<string>;
  /** Returns human-readable validation errors; empty array = valid. */
  validate(request: RunRequest): string[];
  /**
   * Iteration 3 (DEF-1 levers): re-runs `base` with each lever moved down and up, at `pathCount` (default 10_000) paths.
   * Reuses run(); each call has a runId so stale results are dropped; aborting `signal` cancels all lever runs.
   * onUpdate receives the growing list as levers finish (status per lever, never silently missing).
   */
  runLevers(base: RunRequest, levers: LeverSpec[], onUpdate: (results: LeverResult[]) => void, signal?: AbortSignal, pathCount?: number): Promise<LeverResult[]>;
}

/* ---------- Levers: "What changes the answer" (iteration 3) ---------- */

export type LeverId = "monthlyContribution" | "horizonYears" | "goalAmount" | "initialAmount";

export interface LeverSpec {
  id: LeverId;
  /** Absolute change applied down (−) and up (+), e.g. 100 (currency/month) or 3 (years). */
  step: number;
}

export interface LeverResult {
  runId: string;
  lever: LeverId;
  direction: "down" | "up";
  /** The changed input value actually used. */
  value: number;
  status: "pending" | "done" | "failed" | "skipped";
  /** Headline metric for the primary portfolio/model: goal probability if a goal exists, else median terminal wealth. */
  metric?: "goalProbability" | "terminalMedian";
  result?: Estimate;
  /** Base value of the same metric, for "from X to Y" wording. */
  baseline?: Estimate;
  /** Readable reason when failed/skipped (e.g. "contribution cannot go below 0"). */
  reason?: string;
}

/* ---------- Data API (database implements in app/src/data/index.ts) ---------- */

export interface LicenseInfo {
  name: string;
  url: string;
  retrieved: string; // YYYY-MM-DD
  license: string;
  licenseUrl?: string;
  attribution?: string;
}

export interface SnapshotAsset {
  id: AssetId;
  label: string;
  source: LicenseInfo;
  transform: string;
  /**
   * Whether the series may be redistributed commercially. "development-only" = allowed for
   * development, not cleared for a commercial release (docs/data_sources.md §7). Absent = not recorded.
   */
  licenseStatus?: "development-only" | "cleared";
  /** Short, user-facing limitations of the series (e.g. smoothing that understates risk). Shown with results. */
  caveats?: string[];
  /** Monthly nominal total returns, decimal, aligned with Snapshot.months. */
  returns: number[];
}

export interface Snapshot {
  snapshotId: string;
  createdAt: string;
  frequency: "monthly";
  period: { start: string; end: string }; // YYYY-MM
  months: string[]; // YYYY-MM, one per row
  assets: SnapshotAsset[];
  /** Monthly inflation, decimal, aligned with months. Optional. */
  inflation?: { source: LicenseInfo; values: number[] };
  /**
   * Bundled snapshots: SHA-256 (lowercase hex) of the file's exact bytes with these 64 hex characters
   * replaced by "0"s (data-pipeline/mcdata/snapshot.py, app/src/data/snapshots.ts).
   * Uploads: SHA-256 of the uploaded file's bytes; the upload's snapshotId is "upload-" + its first 12 hex chars.
   */
  checksumSha256: string;
}

export interface SnapshotManifestEntry {
  /** Iteration 3: at most one current entry is the UI default (now the 1926–2025 snapshot). */
  isDefault?: boolean;
  /** Iteration 3: beginner presets file derived from this snapshot, must equal `presets-<snapshotId>.json`. */
  presetsFile?: string;
  snapshotId: string;
  file: string; // path relative to /data/
  period: { start: string; end: string };
  assets: Array<{ id: AssetId; label: string }>;
  status: "current" | "superseded";
  /** Suggested display defaults, e.g. for presets. */
  description: string;
}

/** A user-uploaded CSV, same shape as a Snapshot (source.name = "User upload"). */
export interface UploadedDataset extends Snapshot {
  fileName: string;
}

export interface DataApi {
  listSnapshots(): Promise<SnapshotManifestEntry[]>;
  loadSnapshot(snapshotId: string): Promise<Snapshot>;
  /** Parses and validates a CSV (docs/data_sources.md §8). Throws Error with a readable message on invalid input. */
  parseReturnsCsv(file: File | string, fileName?: string): Promise<{ dataset: UploadedDataset; warnings: string[] }>;
  /** Uploaded datasets are kept in memory for the session only. */
  getUploadedDataset(checksumSha256: string): UploadedDataset | undefined;
  /** Iteration 3 (DEF-2, D8): beginner presets derived from a bundled snapshot. */
  loadPresets(): Promise<PresetSet>;
}

/* ---------- Beginner presets (iteration 3, D8) ---------- */
// File: app/public/data/presets-<snapshotId>.json, listed in manifest via PresetSet.snapshotId.

export type PresetLevel = "cautious" | "middle" | "hopeful";
export type PresetAssetKind = "stocks" | "bonds" | "cash";

export interface PresetSet {
  schemaVersion: 1;
  /** Snapshot the numbers were derived from (reproducible). */
  snapshotId: string;
  /** Plain-language method, shown in the UI and methodology, e.g. "low/typical/high 20-year periods of US history 1926–2025". */
  method: string;
  /** Mandatory disclosure, e.g. "Based on US history only; other markets differ." */
  disclosure: string;
  /**
   * Owner decision 2026-11-18: presets are REAL (inflation-adjusted) returns, cautious/middle/hopeful = 10th/50th/90th
   * percentile of 20-year periods. A RunRequest built from presets must set inflationAdjusted: true and inflationAnnual: 0
   * (the returns are already in today's money) — never deflate them twice.
   */
  basis: "real";
  assets: Array<{
    kind: PresetAssetKind;
    /** Snapshot asset id the numbers come from, e.g. "us_equity". */
    sourceAssetId: string;
    label: string;
    levels: Record<PresetLevel, { expectedAnnualReturn: number; annualVolatility: number; explanation: string }>;
  }>;
  /** Correlation matrix between the asset kinds above (same order), from the same snapshot. */
  correlation: number[][];
  checksumSha256: string;
}

export interface SavedScenario {
  id: string;
  name: string;
  savedAt: string;
  request: RunRequest;
  lastFingerprint?: string;
}

/** IndexedDB-backed; must not throw when storage is unavailable (falls back to memory). */
export interface ScenarioStore {
  available(): Promise<boolean>;
  save(name: string, request: RunRequest, lastFingerprint?: string): Promise<SavedScenario>;
  list(): Promise<SavedScenario[]>;
  get(id: string): Promise<SavedScenario | undefined>;
  remove(id: string): Promise<void>;
}

/* ---------- Validation report (iteration 2; generated by scripts/validate, rendered by the Validation page) ---------- */
// Published at `${import.meta.env.BASE_URL}validation/report.json` (file: app/public/validation/report.json).

export type ValidationCategory =
  | "closed-form" | "statistical" | "determinism" | "cross-implementation"
  | "golden" | "coverage" | "convergence" | "calibration" | "security";

export interface ValidationCase {
  /** e.g. "V3" */
  id: string;
  name: string;
  category: ValidationCategory;
  status: "pass" | "fail" | "skipped";
  /** Human-readable, e.g. "|error| < 4 SE" */
  tolerance?: string;
  expected?: string;
  measured?: string;
  details?: string;
}

export interface ValidationReport {
  schemaVersion: 1;
  generatedAt: string; // ISO
  engineVersion: string;
  gitCommit?: string;
  /** e.g. "local Windows x86_64, rustc 1.100" or "GitHub Actions ubuntu-latest" */
  environment: string;
  summary: { passed: number; failed: number; skipped: number };
  cases: ValidationCase[];
  /** Error vs. path count, for the convergence chart (expected slope ≈ -0.5 on log-log). */
  convergence?: Array<{
    caseId: string;
    label: string;
    points: Array<{ n: number; absError: number; standardError: number }>;
    fittedSlope?: number;
  }>;
  benchmarks?: Array<{ name: string; paths: number; years: number; assets: number; ms: number; environment: string }>;
  /** Methodology §8: share of historical outcomes inside the predicted 90% band. */
  calibration?: Array<{ model: ModelId; horizonYears: number; windows: number; coverage90: number; note: string }>;
}
