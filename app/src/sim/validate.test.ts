// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { RunRequest } from "../contracts/types";
import { validRequest } from "./fixtures.testutil";
import { validateRequest } from "./validate";

const errorsOf = (overrides: Partial<RunRequest>) => validateRequest(validRequest(overrides)).join("\n");

describe("validateRequest", () => {
  it("accepts a valid goal request", () => {
    expect(validateRequest(validRequest())).toEqual([]);
  });

  it("checks the horizon is a whole number of years in 1..50", () => {
    expect(errorsOf({ horizonYears: 0 })).toMatch(/horizon/i);
    expect(errorsOf({ horizonYears: 51 })).toMatch(/horizon/i);
    expect(errorsOf({ horizonYears: 10.5 })).toMatch(/horizon/i);
  });

  it("checks amounts", () => {
    expect(errorsOf({ initialAmount: -1 })).toMatch(/initial amount/i);
    expect(errorsOf({ initialAmount: 0, monthlyContribution: 0 })).toMatch(/positive/i);
    expect(errorsOf({ annualFee: 0.2 })).toMatch(/fee/i);
    expect(errorsOf({ monthlyContribution: Number.NaN })).toMatch(/contribution/i);
  });

  it("requires a goal for the goal template and 2–3 portfolios for comparison", () => {
    expect(errorsOf({ goalAmount: undefined })).toMatch(/goal/i);
    expect(errorsOf({ template: "compare" })).toMatch(/2 to 3 portfolios/i);
  });

  it("checks portfolio weights and ids", () => {
    expect(errorsOf({ portfolios: [{ id: "p", label: "P", weights: { eq: 0.7, bd: 0.7 } }] })).toMatch(/sum to 100%/);
    expect(errorsOf({ portfolios: [{ id: "p", label: "P", weights: { eq: 1.2, bd: -0.2 } }] })).toMatch(/negative/);
    expect(errorsOf({ portfolios: [{ id: "p", label: "P", weights: { gold: 1 } }] })).toMatch(/unknown asset "gold"/);
    const twin = { id: "p", label: "P", weights: { eq: 1 } };
    expect(errorsOf({ template: "compare", portfolios: [twin, twin] })).toMatch(/unique/);
  });

  it("checks models against the data source", () => {
    expect(errorsOf({ models: [] })).toMatch(/model/i);
    expect(errorsOf({ models: ["bootstrap"] })).toMatch(/bootstrap.*historical data/i);
    expect(errorsOf({ models: ["lognormal", "lognormal"] })).toMatch(/twice/);
  });

  it("checks path count and seed", () => {
    expect(errorsOf({ pathCount: 999 })).toMatch(/path count/i);
    expect(errorsOf({ pathCount: 10_001 })).toMatch(/even/i);
    expect(errorsOf({ seed: "12abc" })).toMatch(/seed/i);
    expect(errorsOf({ seed: "18446744073709551616" })).toMatch(/seed/i);
    expect(errorsOf({ seed: "18446744073709551615" })).toBe("");
  });

  it("checks assumptions: ranges, correlation shape and positive semi-definiteness", () => {
    const base = validRequest().data;
    if (base.kind !== "assumptions") throw new Error("fixture");
    const withAssumptions = (patch: Partial<typeof base>) => errorsOf({ data: { ...base, ...patch } });
    expect(withAssumptions({ assets: [{ ...base.assets[0]!, annualVolatility: -0.1 }, base.assets[1]!] })).toMatch(/volatility/i);
    expect(withAssumptions({ correlation: [[1, 0.2], [0.3, 1]] })).toMatch(/symmetric/i);
    expect(withAssumptions({ correlation: [[1, 0.2]] })).toMatch(/2×2/);
    const three = [0, 1, 2].map((i) => ({ id: `a${i}`, label: `A${i}`, expectedAnnualReturn: 0.05, annualVolatility: 0.1 }));
    const notPsd = errorsOf({
      portfolios: [{ id: "p", label: "P", weights: { a0: 1 } }],
      data: { kind: "assumptions", assets: three, correlation: [[1, 0.9, -0.9], [0.9, 1, 0.9], [-0.9, 0.9, 1]] },
    });
    expect(notPsd).toMatch(/not a valid correlation matrix/i);
  });
  it("accepts the Student-t model with any data source", () => {
    expect(errorsOf({ models: ["lognormal", "studentT"] })).toBe("");
  });

  it("requires historical data for historical replay", () => {
    expect(errorsOf({ models: ["replay"] })).toMatch(/historical replay needs historical data/i);
    expect(errorsOf({ models: ["replay"], data: { kind: "snapshot", snapshotId: "s" } })).toBe("");
  });
});
