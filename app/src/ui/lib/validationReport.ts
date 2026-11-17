// Defensive reader for validation/report.json (contract: ValidationReport). The file is produced by
// scripts/validate.sh, but the page must never trust its shape: anything malformed is either
// dropped (a bad row) or reported as an unreadable file (a bad top level). Text is rendered by
// React (escaped), and capped in length here.
import type { ModelId, ValidationCase, ValidationCategory, ValidationReport } from "../../contracts/types";

export const CATEGORIES: Record<ValidationCategory, string> = {
  "closed-form": "Known formula",
  statistical: "Statistical",
  determinism: "Reproducibility",
  "cross-implementation": "Second implementation",
  golden: "Stored reference values",
  coverage: "Interval coverage",
  convergence: "Convergence",
  calibration: "Calibration",
  security: "Security",
};
const MODELS: ReadonlySet<string> = new Set<ModelId>(["lognormal", "bootstrap", "studentT", "replay"]);
const STATUSES: ReadonlySet<string> = new Set(["pass", "fail", "skipped"]);
const MAX_TEXT = 600;
const MAX_ROWS = 2000;

export type ParseResult = { ok: true; report: ValidationReport; dropped: number } | { ok: false; reason: string };

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const text = (x: unknown): string | undefined => (typeof x === "string" ? x.slice(0, MAX_TEXT) : undefined);
const count = (x: unknown): number | null => (isNum(x) && x >= 0 && Number.isInteger(x) ? x : null);

function parseCase(x: unknown): ValidationCase | null {
  if (!isObj(x)) return null;
  const id = text(x.id);
  const name = text(x.name);
  const status = text(x.status);
  const category = text(x.category);
  if (!id || !name || !status || !STATUSES.has(status) || !category || !(category in CATEGORIES)) return null;
  const c: ValidationCase = { id, name, category: category as ValidationCategory, status: status as ValidationCase["status"] };
  for (const k of ["tolerance", "expected", "measured", "details"] as const) {
    const v = text(x[k]);
    if (v !== undefined) c[k] = v;
  }
  return c;
}

function list<T>(x: unknown, parse: (v: unknown) => T | null): { rows: T[]; dropped: number } {
  if (!Array.isArray(x)) return { rows: [], dropped: 0 };
  const rows: T[] = [];
  let dropped = 0;
  for (const v of x.slice(0, MAX_ROWS)) {
    const r = parse(v);
    if (r === null) dropped++;
    else rows.push(r);
  }
  return { rows, dropped: dropped + Math.max(0, x.length - MAX_ROWS) };
}

type Convergence = NonNullable<ValidationReport["convergence"]>[number];
function parseConvergence(x: unknown): Convergence | null {
  if (!isObj(x)) return null;
  const caseId = text(x.caseId);
  const label = text(x.label);
  if (!caseId || !label || !Array.isArray(x.points)) return null;
  // Log-log chart: keep only points with positive, finite values.
  const points = x.points
    .filter(isObj)
    .filter((p) => isNum(p.n) && p.n > 0 && isNum(p.absError) && p.absError >= 0 && isNum(p.standardError) && p.standardError > 0)
    .map((p) => ({ n: p.n as number, absError: p.absError as number, standardError: p.standardError as number }))
    .sort((a, b) => a.n - b.n);
  if (points.length < 2) return null;
  return { caseId, label, points, ...(isNum(x.fittedSlope) ? { fittedSlope: x.fittedSlope } : {}) };
}

type Benchmark = NonNullable<ValidationReport["benchmarks"]>[number];
function parseBenchmark(x: unknown): Benchmark | null {
  if (!isObj(x)) return null;
  const name = text(x.name);
  const environment = text(x.environment) ?? "";
  if (!name || !isNum(x.paths) || !isNum(x.years) || !isNum(x.assets) || !isNum(x.ms) || x.ms < 0) return null;
  return { name, paths: x.paths, years: x.years, assets: x.assets, ms: x.ms, environment };
}

type Calibration = NonNullable<ValidationReport["calibration"]>[number];
function parseCalibration(x: unknown): Calibration | null {
  if (!isObj(x)) return null;
  const model = text(x.model);
  if (!model || !MODELS.has(model)) return null;
  if (!isNum(x.horizonYears) || !isNum(x.windows) || !isNum(x.coverage90) || x.coverage90 < 0 || x.coverage90 > 1) return null;
  return { model: model as ModelId, horizonYears: x.horizonYears, windows: x.windows, coverage90: x.coverage90, note: text(x.note) ?? "" };
}

export function parseValidationReport(json: unknown): ParseResult {
  if (!isObj(json)) return { ok: false, reason: "the file is not a JSON object" };
  if (json.schemaVersion !== 1) return { ok: false, reason: `unsupported schema version ${JSON.stringify(json.schemaVersion ?? null)}` };
  const generatedAt = text(json.generatedAt);
  if (!generatedAt || Number.isNaN(Date.parse(generatedAt))) return { ok: false, reason: "the generation date is missing or invalid" };
  const engineVersion = text(json.engineVersion);
  if (!engineVersion) return { ok: false, reason: "the engine version is missing" };
  if (!Array.isArray(json.cases)) return { ok: false, reason: "the list of cases is missing" };
  const s = isObj(json.summary) ? json.summary : {};
  const passed = count(s.passed);
  const failed = count(s.failed);
  const skipped = count(s.skipped);
  if (passed === null || failed === null || skipped === null) return { ok: false, reason: "the summary counts are missing or invalid" };

  const cases = list(json.cases, parseCase);
  const convergence = list(json.convergence, parseConvergence);
  const benchmarks = list(json.benchmarks, parseBenchmark);
  const calibration = list(json.calibration, parseCalibration);
  const gitCommit = text(json.gitCommit);
  const report: ValidationReport = {
    schemaVersion: 1,
    generatedAt,
    engineVersion,
    environment: text(json.environment) ?? "not recorded",
    summary: { passed, failed, skipped },
    cases: cases.rows,
    ...(gitCommit ? { gitCommit } : {}),
    ...(convergence.rows.length ? { convergence: convergence.rows } : {}),
    ...(benchmarks.rows.length ? { benchmarks: benchmarks.rows } : {}),
    ...(calibration.rows.length ? { calibration: calibration.rows } : {}),
  };
  return { ok: true, report, dropped: cases.dropped + convergence.dropped + benchmarks.dropped + calibration.dropped };
}

/** Least-squares slope of log10(absError) on log10(n); undefined when it cannot be computed. */
export function logLogSlope(points: Array<{ n: number; absError: number }>): number | undefined {
  const pts = points.filter((p) => p.n > 0 && p.absError > 0);
  if (pts.length < 2) return undefined;
  const xs = pts.map((p) => Math.log10(p.n));
  const ys = pts.map((p) => Math.log10(p.absError));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxy = 0;
  let sxx = 0;
  xs.forEach((x, i) => {
    sxy += (x - mx) * (ys[i]! - my);
    sxx += (x - mx) ** 2;
  });
  return sxx > 0 ? sxy / sxx : undefined;
}
