// Assembles the validation report (ValidationReport, app/src/contracts/types.ts) from the
// machine-readable results the suites wrote into one directory (scripts/validate.sh):
//   case-<id>.json          one ValidationCase each (cargo tests, pytest, vitest V8)
//   convergence-<id>.json   convergence series (V7)
//   wasm.json               {cases, benchmarks} from validation/wasm_golden.mjs
//   benchmarks-native.jsonl one benchmark per line from engine-bench --json
//   calibration.json        calibration rows from engine-calibrate
//   suites.json             {suite: "pass" | "fail" | "skipped"} written by validate.sh
// Every expected case that did not report is listed as "fail" (its suite ran) or "skipped".
//
// Usage: node scripts/build-report.mjs <results-dir> <report.json>
// Env: VALIDATION_ENV (environment text), GIT_COMMIT (optional).
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Case ids each suite must report, so a crashed or missing test cannot pass silently. */
export const EXPECTED = {
  cargo: ["V1", "V1b", "V2", "V2b", "V3", "V4", "V5", "V6", "V6t", "V7", "V9", "V10", "V12", "V13", "V14", "V14b", "T1", "T2", "R1"],
  pytest: ["V11", "V11b", "V11c", "V11d", "V11e", "V11f", "V11g", "V11h", "V11i"],
  wasm: ["V13w"],
  vitest: ["V8"],
};

export const CALIBRATION_GATED_MODELS = ["lognormal", "studentT"];

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

/** Natural order: V1 < V1b < V2 < V10 < T1 (V cases first). */
function caseOrder(a, b) {
  const key = (id) => {
    const m = /^([A-Z]+)(\d+)([a-z]*)$/.exec(id) ?? [id, id, "0", ""];
    return [m[1] === "V" ? "" : m[1], Number(m[2]), m[3]];
  };
  const [ka, kb] = [key(a.id), key(b.id)];
  for (let i = 0; i < 3; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
  return 0;
}

/** One public pass/fail case per parametric model, gated at 85–95% on every current snapshot. */
export function calibrationCases(calibration = [], snapshotIds = [...new Set(calibration.map((r) => r.snapshotId).filter(Boolean))]) {
  return CALIBRATION_GATED_MODELS.map((model, index) => {
    const rows = snapshotIds.map((snapshotId) => calibration.find((r) => r.model === model && r.snapshotId === snapshotId));
    const complete = snapshotIds.length > 0 && rows.every(Boolean);
    const passing = complete && rows.every((r) => r.coverage90 >= 0.85 && r.coverage90 <= 0.95);
    const measured = rows.map((r, i) => r
      ? `${snapshotIds[i]} ${Math.round(r.coverage90 * 1000) / 10}% (${r.windows} windows)`
      : `${snapshotIds[i] ?? "snapshot"}: no calibration result`).join("; ");
    const independent = rows.filter(Boolean).map((r) => r.effectiveWindows).filter(Number.isFinite);
    const independentText = independent.length
      ? ` about ${independent[0]} independent outcomes per snapshot${new Set(independent).size > 1 ? ` (counts: ${independent.join(", ")})` : ""}.`
      : "";
    const notes = rows.filter(Boolean).map((r) => r.note).join(" ");
    const issues = rows.flatMap((r, i) => {
      if (!r) return [`${snapshotIds[i] ?? "A required snapshot"}: no calibration result`];
      if (r.coverage90 < 0.85) return [`${snapshotIds[i]}: band too narrow (${Math.round(r.coverage90 * 1000) / 10}%)`];
      if (r.coverage90 > 0.95) return [`${snapshotIds[i]}: band too wide (${Math.round(r.coverage90 * 1000) / 10}%)`];
      return [];
    });
    const why = complete && issues.length === 0
      ? "Every required snapshot is within the stated range."
      : `Calibration gate failed: ${issues.join("; ") || "no current snapshots were supplied"}.`;
    return {
      id: `C${index + 1}`,
      name: `Calibration coverage: ${model} parameter uncertainty`,
      category: "calibration",
      status: passing ? "pass" : "fail",
      tolerance: "85–95% of historical outcomes inside the nominal 90% band on each current snapshot",
      expected: "85–95% at every current snapshot",
      measured: measured || "no calibration snapshots were supplied",
      details: `${why}${independentText}${notes ? ` bootstrap reference rows: ${calibration.filter((r) => r.model === "bootstrap").map((r) => `${r.snapshotId ?? "snapshot"} ${Math.round(r.coverage90 * 100)}%`).join(", ")}. ${notes}` : ""}`,
    };
  });
}

export function buildReport(dir, { engineVersion, environment, gitCommit, generatedAt, calibrationSnapshotIds }) {
  const files = readdirSync(dir);
  const suites = existsSync(join(dir, "suites.json")) ? readJson(join(dir, "suites.json")) : {};
  const wasm = files.includes("wasm.json") ? readJson(join(dir, "wasm.json")) : { cases: [], benchmarks: [] };
  const cases = [...files.filter((f) => /^case-.*\.json$/.test(f)).map((f) => readJson(join(dir, f))), ...wasm.cases];

  const seen = new Set(cases.map((c) => c.id));
  for (const [suite, ids] of Object.entries(EXPECTED)) {
    const state = suites[suite] ?? "skipped";
    for (const id of ids.filter((i) => !seen.has(i))) {
      cases.push({
        id,
        name: `${id} (no result recorded)`,
        category: suite === "pytest" ? "cross-implementation" : "statistical",
        status: state === "skipped" ? "skipped" : "fail",
        details: state === "skipped" ? `The ${suite} suite was not run.` : `The ${suite} suite ran (${state}) but this case wrote no result.`,
      });
    }
  }
  cases.sort(caseOrder);

  const benchmarks = [
    ...(files.includes("benchmarks-native.jsonl")
      ? readFileSync(join(dir, "benchmarks-native.jsonl"), "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l))
      : []),
    ...wasm.benchmarks,
  ].map((b) => ({ ...b, ms: Math.round(b.ms * 10) / 10 }));
  const convergence = files.filter((f) => /^convergence-.*\.json$/.test(f)).map((f) => readJson(join(dir, f)));
  const calibration = files.includes("calibration.json") ? readJson(join(dir, "calibration.json")) : undefined;
  cases.push(...calibrationCases(calibration ?? [], calibrationSnapshotIds));

  const count = (status) => cases.filter((c) => c.status === status).length;
  return {
    schemaVersion: 1,
    generatedAt,
    engineVersion,
    ...(gitCommit ? { gitCommit } : {}),
    environment,
    summary: { passed: count("pass"), failed: count("fail"), skipped: count("skipped") },
    cases,
    ...(convergence.length > 0 ? { convergence } : {}),
    ...(benchmarks.length > 0 ? { benchmarks } : {}),
    ...(calibration ? { calibration } : {}),
  };
}

function main() {
  const [dir, out] = process.argv.slice(2);
  if (!dir || !out) {
    console.error("usage: node scripts/build-report.mjs <results-dir> <report.json>");
    process.exit(2);
  }
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const cargo = readFileSync(join(root, "engine/Cargo.toml"), "utf8");
  const engineVersion = /^version = "(.*)"$/m.exec(cargo)?.[1] ?? "unknown";
  const manifest = readJson(join(root, "app/public/data/manifest.json"));
  const calibrationSnapshotIds = manifest.filter((entry) => entry.status === "current").map((entry) => entry.snapshotId);
  const report = buildReport(dir, {
    engineVersion,
    environment: process.env.VALIDATION_ENV || `local ${process.platform} ${process.arch}`,
    gitCommit: process.env.GIT_COMMIT || undefined,
    generatedAt: new Date().toISOString(),
    calibrationSnapshotIds,
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
  const { passed, failed, skipped } = report.summary;
  console.log(`validation report: ${passed} passed, ${failed} failed, ${skipped} skipped -> ${out}`);
  if (failed > 0) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
