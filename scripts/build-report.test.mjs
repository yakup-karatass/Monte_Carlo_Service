// node --test scripts/   (no dependencies)
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildReport, EXPECTED } from "./build-report.mjs";

const meta = { engineVersion: "9.9.9", environment: "test", generatedAt: "2026-01-01T00:00:00.000Z" };

function resultsDir(files) {
  const dir = mkdtempSync(join(tmpdir(), "report-"));
  for (const [name, value] of Object.entries(files)) {
    writeFileSync(join(dir, name), typeof value === "string" ? value : JSON.stringify(value));
  }
  return dir;
}

const pass = (id) => ({ id, name: id, category: "statistical", status: "pass" });

test("collects cases, convergence, benchmarks and calibration into the contract shape", () => {
  const dir = resultsDir({
    "case-V2.json": pass("V2"),
    "case-V10.json": pass("V10"),
    "case-V1.json": { ...pass("V1"), status: "fail" },
    "convergence-V7.json": { caseId: "V7", label: "x", points: [{ n: 1, absError: 1, standardError: 1 }], fittedSlope: -0.5 },
    "benchmarks-native.jsonl": `${JSON.stringify({ name: "n", paths: 1, years: 1, assets: 1, ms: 1.234, environment: "e" })}\n`,
    "wasm.json": { cases: [pass("V13w")], benchmarks: [{ name: "w", paths: 1, years: 1, assets: 1, ms: 2, environment: "e" }] },
    "calibration.json": [{ model: "lognormal", horizonYears: 10, windows: 5, coverage90: 0.8, note: "n" }],
    "suites.json": { cargo: "fail", pytest: "skipped", wasm: "pass", vitest: "pass" },
  });
  const r = buildReport(dir, meta);
  assert.equal(r.schemaVersion, 1);
  assert.equal(r.engineVersion, "9.9.9");
  assert.deepEqual(r.cases.slice(0, 4).map((c) => c.id), ["V1", "V1b", "V2", "V2b"]);
  assert.equal(r.convergence[0].fittedSlope, -0.5);
  assert.deepEqual(r.benchmarks.map((b) => b.ms), [1.2, 2]);
  assert.equal(r.calibration[0].coverage90, 0.8);
  assert.equal("gitCommit" in r, false);
});

test("an expected case that did not report fails if its suite ran, and is skipped if not", () => {
  const dir = resultsDir({ "suites.json": { cargo: "fail", pytest: "skipped" } });
  const r = buildReport(dir, meta);
  const byId = Object.fromEntries(r.cases.map((c) => [c.id, c]));
  assert.equal(byId.V3.status, "fail");
  assert.equal(byId.V11.status, "skipped");
  assert.equal(byId.V8.status, "skipped"); // vitest suite absent from suites.json
  const total = Object.values(EXPECTED).flat().length;
  assert.equal(r.summary.failed + r.summary.skipped + r.summary.passed, total);
});
