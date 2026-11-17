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
  cargo: ["V1", "V1b", "V2", "V2b", "V3", "V4", "V5", "V6", "V6t", "V7", "V9", "V10", "V12", "V13", "T1", "T2", "R1"],
  pytest: ["V11", "V11b", "V11c", "V11d", "V11e", "V11f", "V11g", "V11h", "V11i"],
  wasm: ["V13w"],
  vitest: ["V8"],
};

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

export function buildReport(dir, { engineVersion, environment, gitCommit, generatedAt }) {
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
  const report = buildReport(dir, {
    engineVersion,
    environment: process.env.VALIDATION_ENV || `local ${process.platform} ${process.arch}`,
    gitCommit: process.env.GIT_COMMIT || undefined,
    generatedAt: new Date().toISOString(),
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
  const { passed, failed, skipped } = report.summary;
  console.log(`validation report: ${passed} passed, ${failed} failed, ${skipped} skipped -> ${out}`);
  if (failed > 0) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
