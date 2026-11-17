// node --test scripts/   (no dependencies)
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildReport, calibrationCases, CALIBRATION_GATED_MODELS, EXPECTED } from "./build-report.mjs";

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
  const total = Object.values(EXPECTED).flat().length + CALIBRATION_GATED_MODELS.length;
  assert.equal(r.summary.failed + r.summary.skipped + r.summary.passed, total);
});

const row = (model, snapshotId, coverage90) => ({ model, horizonYears: 10, windows: 40, coverage90, note: "n", snapshotId, effectiveWindows: 4 });

test("calibration pass line: each parametric model passes only if 85–95% on every snapshot", () => {
  const calibration = [
    row("lognormal", "a", 0.85), row("lognormal", "b", 0.95),
    row("studentT", "a", 0.9), row("studentT", "b", 0.975),
    row("bootstrap", "a", 0.65), row("bootstrap", "b", 0.92),
  ];
  const cases = calibrationCases(calibration);
  const byId = Object.fromEntries(cases.map((c) => [c.id, c]));
  assert.deepEqual(cases.map((c) => c.id), ["C1", "C2"]);
  assert.equal(byId.C1.status, "pass");
  assert.equal(byId.C1.category, "calibration");
  assert.equal(byId.C2.status, "fail");
  assert.match(byId.C2.measured, /b 97\.5%/);
  assert.match(byId.C2.details, /too wide/);
  assert.match(byId.C1.details, /bootstrap.*a 65%.*b 92%/);
  assert.match(byId.C1.details, /about 4 independent/);
});

test("calibration pass line fails when a model has no rows, and when coverage is too narrow", () => {
  const cases = calibrationCases([row("lognormal", "a", 0.79)]);
  assert.equal(cases[0].status, "fail");
  assert.match(cases[0].details, /too narrow/);
  assert.equal(cases[1].status, "fail");
  assert.match(cases[1].measured, /no calibration result/);
});

test("the report always carries the calibration pass-line cases", () => {
  const dir = resultsDir({ "calibration.json": [row("lognormal", "a", 0.9), row("studentT", "a", 0.9)] });
  const ids = buildReport(dir, meta).cases.map((c) => c.id);
  assert.ok(ids.includes("C1") && ids.includes("C2"));
});
