// Checks the WASM build against the native golden vectors (V13) and times the
// 100,000 paths x 30 years x 3 assets benchmark inside V8 (Node), single-threaded, per model.
//
// Usage (from the project root, after scripts/build-engine.sh or wasm-pack):
//   node validation/wasm_golden.mjs [--json <file>]
// With --json, also writes {cases, benchmarks} for scripts/build-report.mjs.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { arch, platform } from "node:os";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const jsonIndex = process.argv.indexOf("--json");
const jsonOut = jsonIndex > 0 ? process.argv[jsonIndex + 1] : undefined;
const pkg = await import(new URL("../app/src/engine-pkg/engine.js", import.meta.url));
pkg.initSync({ module: readFileSync(join(root, "app/src/engine-pkg/engine_bg.wasm")) });

const specJson = readFileSync(join(root, "engine/tests/data/golden_spec.json"), "utf8");
const golden = JSON.parse(readFileSync(join(root, "engine/tests/data/golden_values.json"), "utf8"));

const failures = [];
const version = pkg.engine_version();
console.log(`engine_version() = ${version} (golden file: ${golden.engineVersion})`);
if (version !== golden.engineVersion) failures.push(`engine version ${version} != golden ${golden.engineVersion}`);
const engine = new pkg.WasmEngine(specJson);
for (const c of golden.cases) {
  const batch = engine.run_batch(c.model, c.portfolio, c.batch);
  const terminal = batch.take_terminal_wealth();
  const bits = new BigUint64Array(terminal.buffer, terminal.byteOffset, terminal.length);
  const got = c.firstTerminalBits.map((_, i) => bits[i].toString());
  const ok = got.every((b, i) => b === c.firstTerminalBits[i]);
  if (!ok) failures.push(`${c.model}: got ${got.join(", ")}`);
  console.log(`${ok ? "PASS" : "FAIL"} ${c.model} portfolio ${c.portfolio} batch ${c.batch}: ${Array.from(terminal.slice(0, 3)).join(", ")}`);
  batch.free();
}
console.log(`validate_spec(golden) = ${pkg.validate_spec(specJson)}`);
console.log(`validate_spec(bad) = ${pkg.validate_spec('{"specVersion":"1"}').slice(0, 120)}...`);

// Benchmark: same scenario shape as `cargo run --release --bin engine-bench`.
const history = Array.from({ length: 600 }, (_, i) => [
  0.04 * Math.sin(i * 0.7) + 0.006, 0.02 * Math.cos(i * 1.3) + 0.003, 0.01 * Math.sin(i * 0.3) + 0.002,
]);
const parametric = {
  logMean: [0.0055, 0.0025, 0.0015], logVol: [0.045, 0.015, 0.003],
  correlation: [[1, 0.2, 0], [0.2, 1, 0.3], [0, 0.3, 1]], antithetic: true,
};
const bench = {
  specVersion: "1",
  assets: ["equity", "bonds", "cash"],
  lognormal: parametric,
  studentT: { ...parametric, degreesOfFreedom: 5 },
  historical: { returns: history, inflation: null, blockLength: null },
  realReturns: true, inflationMonthly: 0.002,
  portfolios: [{ id: "p", weights: [0.6, 0.3, 0.1] }],
  horizonYears: 30, initialAmount: 10000, monthlyContribution: 500, contributionGrowth: 0.02, annualFee: 0.002,
  rebalancing: "monthly", goalAmount: 400000, pathCount: 100000, batchSize: 1000, seed: "2026",
};
const benchEngine = new pkg.WasmEngine(JSON.stringify(bench));
const info = JSON.parse(benchEngine.info_json());
const environment = `wasm in Node ${process.version} (V8), single thread, ${platform()} ${arch()}`;
const benchmarks = [];
for (const model of ["lognormal", "bootstrap", "studentT", "replay"]) {
  const paths = model === "replay" ? info.replayWindows : bench.pathCount;
  const t0 = performance.now();
  for (let b = 0; b < Math.ceil(paths / bench.batchSize); b++) {
    const batch = benchEngine.run_batch(model, 0, b);
    batch.take_yearly_wealth();
    batch.take_terminal_wealth();
    batch.free();
  }
  const ms = performance.now() - t0;
  benchmarks.push({ name: `engine ${version} ${model} (wasm)`, paths, years: 30, assets: 3, ms, environment });
  console.log(`wasm ${model}: ${paths} paths x 30 years x 3 assets in ${(ms / 1000).toFixed(3)} s`);
}

if (jsonOut) {
  const passed = failures.length === 0;
  const result = {
    cases: [{
      id: "V13w",
      name: "Golden vectors (wasm): the WebAssembly build reproduces the native output bits",
      category: "golden",
      status: passed ? "pass" : "fail",
      tolerance: "bit-identical",
      expected: `${golden.cases.length} stored cases (all 4 models), engine ${golden.engineVersion}`,
      measured: passed ? "identical" : failures.join("; "),
      details: environment,
    }],
    benchmarks,
  };
  writeFileSync(jsonOut, JSON.stringify(result, null, 2));
}

if (failures.length > 0) {
  console.error(`${failures.length} golden check(s) failed`);
  process.exit(1);
}
