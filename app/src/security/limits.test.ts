// @vitest-environment node
// Security review (docs/SECURITY_REVIEW.md): hostile RunRequests and EngineSpecs (resource exhaustion,
// non-finite numbers, oversized shapes) are rejected at both layers: the app validator and the
// engine's own validation behind the wasm boundary (which must never trust its caller).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import * as pkg from "../engine-pkg/engine.js";
import type { RunRequest } from "../contracts/types";
import { validRequest } from "../sim/fixtures.testutil";
import { estimateRunMemoryBytes, MAX_PATHS, MEMORY_BUDGET_BYTES, validateRequest } from "../sim/validate";
import { PATH_COUNTS } from "../ui/wizard/draft";

const fromRoot = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const goldenSpec = JSON.parse(readFileSync(fromRoot("engine/tests/data/golden_spec.json"), "utf8")) as Record<string, unknown>;

beforeAll(() => {
  pkg.initSync({ module: readFileSync(fileURLToPath(new URL("../engine-pkg/engine_bg.wasm", import.meta.url))) });
});

const engineErrors = (spec: unknown): string[] => JSON.parse(pkg.validate_spec(typeof spec === "string" ? spec : JSON.stringify(spec))) as string[];
const withSpec = (patch: Record<string, unknown>) => ({ ...goldenSpec, ...patch });

describe("app validator rejects hostile RunRequests", () => {
  const hostile: Array<[string, Partial<RunRequest> | Record<string, unknown>]> = [
    ["pathCount 1e9", { pathCount: 1_000_000_000 }],
    ["pathCount 2^53", { pathCount: 2 ** 53 }],
    ["pathCount Infinity", { pathCount: Infinity }],
    ["pathCount NaN", { pathCount: NaN }],
    ["pathCount fractional", { pathCount: 10_000.5 }],
    ["pathCount as string", { pathCount: "100000" }],
    ["horizon 1000 years", { horizonYears: 1000 }],
    ["horizon negative", { horizonYears: -1 }],
    ["horizon Infinity", { horizonYears: Infinity }],
    ["initial amount Infinity", { initialAmount: Infinity }],
    ["initial amount 1e308 with Infinity contribution", { monthlyContribution: Infinity }],
    ["fee 100%", { annualFee: 1 }],
    ["seed above u64", { seed: "18446744073709551616" }],
    ["seed with 10k digits", { seed: "9".repeat(10_000) }],
    ["seed with sign", { seed: "-1" }],
    ["unknown model", { models: ["lognormal", "__proto__"] as never }],
    ["duplicate model", { models: ["lognormal", "lognormal"] }],
    ["11 portfolios", { portfolios: Array.from({ length: 11 }, (_, i) => ({ id: `p${i}`, label: "x", weights: { eq: 1 } })) }],
  ];
  for (const [name, patch] of hostile) {
    it(`rejects ${name}`, () => {
      expect(validateRequest({ ...validRequest(), ...patch } as RunRequest).length).toBeGreaterThan(0);
    });
  }

  it("rejects 11 assumption assets and a non-PSD correlation", () => {
    const assets = Array.from({ length: 11 }, (_, i) => ({ id: `a${i}`, label: `A${i}`, expectedAnnualReturn: 0.05, annualVolatility: 0.1 }));
    const correlation = assets.map((_, i) => assets.map((__, j) => (i === j ? 1 : -0.9)));
    const r = { ...validRequest(), data: { kind: "assumptions", assets, correlation } } as unknown as RunRequest;
    expect(validateRequest(r).join(" ")).toMatch(/1 to 10 assets/);
  });

  it("accepts the baseline fixture (control)", () => {
    expect(validateRequest(validRequest())).toEqual([]);
  });

  it("SEC-08 (fixed): a structurally malformed request yields errors instead of throwing", () => {
    for (const bad of [
      { template: "goal" },
      null,
      "x",
      { ...validRequest(), portfolios: null },
      { ...validRequest(), data: null },
      { ...validRequest(), data: { kind: "assumptions" } },
      { ...validRequest(), models: "lognormal" },
      { ...validRequest(), portfolios: [{ id: "p", label: "p" }] },
    ]) {
      expect(validateRequest(bad as unknown as RunRequest).length).toBeGreaterThan(0);
    }
  });

  it("SEC-06 (fixed): the path cap matches the wizard's largest choice", () => {
    expect(MAX_PATHS).toBe(Math.max(...PATH_COUNTS));
    expect(validateRequest({ ...validRequest(), pathCount: MAX_PATHS })).toEqual([]);
    expect(validateRequest({ ...validRequest(), pathCount: MAX_PATHS + 2 }).join(" ")).toMatch(/path count/);
  });

  it("SEC-06 (fixed): the wizard's largest run fits the memory budget; a bigger one is refused", () => {
    const portfolios = ["a", "b", "c"].map((id) => ({ id, label: id, weights: { eq: 0.6, bd: 0.4 } }));
    const biggest = {
      ...validRequest(),
      horizonYears: 50,
      portfolios,
      models: ["lognormal", "bootstrap", "studentT", "replay"],
      data: { kind: "snapshot", snapshotId: "s" },
      pathCount: MAX_PATHS,
    } as RunRequest;
    expect(estimateRunMemoryBytes(biggest)).toBeLessThanOrEqual(MEMORY_BUDGET_BYTES);
    expect(validateRequest(biggest).join(" ")).not.toMatch(/memory/);
    // 4 portfolios exceed the 3-portfolio limit anyway; the budget is checked on its own here.
    const tooBig = { ...biggest, portfolios: [...portfolios, { id: "d", label: "d", weights: { eq: 1 } }, { id: "e", label: "e", weights: { eq: 1 } }] };
    expect(estimateRunMemoryBytes(tooBig)).toBeGreaterThan(MEMORY_BUDGET_BYTES);
    expect(validateRequest(tooBig).join(" ")).toMatch(/MB of memory/);
  });
});

describe("engine (wasm) rejects hostile EngineSpecs on its own", () => {
  it("accepts the golden spec (control)", () => {
    expect(engineErrors(goldenSpec)).toEqual([]);
  });

  const hostile: Array<[string, Record<string, unknown>]> = [
    ["pathCount above the engine cap", { pathCount: 10_000_001 }],
    ["pathCount 0", { pathCount: 0 }],
    ["batchSize above the cap", { batchSize: 100_001 }],
    ["batchSize 0", { batchSize: 0 }],
    ["horizonYears 51", { horizonYears: 51 }],
    ["horizonYears 65535", { horizonYears: 65_535 }],
    ["11 assets", { assets: Array.from({ length: 11 }, (_, i) => `a${i}`) }],
    ["duplicate asset ids", { assets: ["x", "x"] }],
    ["annual fee 50%", { annualFee: 0.5 }],
    ["seed above u64", { seed: "18446744073709551616" }],
    ["seed not a number", { seed: "abc" }],
    ["wrong spec version", { specVersion: "999" }],
    ["11 portfolios", { portfolios: Array.from({ length: 11 }, (_, i) => ({ id: `p${i}`, weights: [1] })) }],
  ];
  for (const [name, patch] of hostile) {
    it(`rejects ${name}`, () => {
      expect(engineErrors(withSpec(patch)).length).toBeGreaterThan(0);
      expect(() => new pkg.WasmEngine(JSON.stringify(withSpec(patch)))).toThrow();
    });
  }

  it("rejects unknown fields (deny_unknown_fields), including __proto__", () => {
    expect(engineErrors(withSpec({ extra: 1 })).length).toBeGreaterThan(0);
    expect(engineErrors(JSON.stringify(goldenSpec).replace(/^\{/, '{"__proto__":{"x":1},')).length).toBeGreaterThan(0);
  });

  it("rejects non-JSON, empty input, and very deep nesting without crashing", () => {
    expect(engineErrors("").length).toBeGreaterThan(0);
    expect(engineErrors("not json").length).toBeGreaterThan(0);
    const deep = "[".repeat(100_000) + "]".repeat(100_000);
    expect(engineErrors(deep).length).toBeGreaterThan(0);
  });

  it("rejects JSON numbers that overflow to infinity", () => {
    expect(engineErrors(JSON.stringify(goldenSpec).replace(/"initialAmount":[^,}]+/, '"initialAmount":1e999')).length).toBeGreaterThan(0);
  });

  it("rejects a run_batch for a portfolio or batch index out of range", () => {
    const e = new pkg.WasmEngine(JSON.stringify(goldenSpec));
    expect(() => e.run_batch("lognormal", 99, 0)).toThrow();
    expect(() => e.run_batch("lognormal", 0, 1_000_000)).toThrow();
    expect(() => e.run_batch("<script>", 0, 0)).toThrow();
    e.free();
  });
});
