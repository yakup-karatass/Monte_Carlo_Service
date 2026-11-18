// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildEngineSpec } from "./buildSpec";
import { annualToMonthlyRate, arithmeticToMonthlyLog, geometricMeanRate } from "./convert";
import { BATCH_SIZE, SPEC_VERSION, STUDENT_T_DEGREES_OF_FREEDOM } from "./engineSpec";
import { validRequest } from "./fixtures.testutil";
import type { ResolvedData } from "./resolveData";

const assumptions = (): ResolvedData => {
  const r = validRequest();
  if (r.data.kind !== "assumptions") throw new Error("fixture");
  return { kind: "assumptions", assetIds: ["eq", "bd"], assets: r.data.assets, correlation: r.data.correlation };
};

const history = (inflation?: number[]): ResolvedData => ({
  kind: "history",
  label: "snap-1",
  assetIds: ["eq", "bd"],
  returns: Array.from({ length: 36 }, (_, i) => [0.01 * Math.sin(i), 0.002]),
  inflation,
  period: { start: "2000-01", end: "2002-12" },
});

describe("buildEngineSpec", () => {
  it("converts assumptions to monthly log parameters and real returns", () => {
    const { spec } = buildEngineSpec(validRequest(), assumptions(), "42");
    const eq = arithmeticToMonthlyLog(0.07, 0.16);
    expect(spec.specVersion).toBe(SPEC_VERSION);
    expect(spec.assets).toEqual(["eq", "bd"]);
    expect(spec.lognormal?.logMean[0]).toBe(eq.logMean);
    expect(spec.lognormal?.logVol[0]).toBe(eq.logVol);
    expect(spec.lognormal?.antithetic).toBe(true);
    expect(spec.historical).toBeNull();
    expect(spec.realReturns).toBe(true);
    expect(spec.inflationMonthly).toBe(annualToMonthlyRate(0.02));
    expect(spec.batchSize).toBe(BATCH_SIZE);
    expect(spec.seed).toBe("42");
  });

  it("maps weights to asset order, with absent assets at 0", () => {
    const req = validRequest({ portfolios: [{ id: "x", label: "X", weights: { bd: 1 } }] });
    expect(buildEngineSpec(req, assumptions(), "1").spec.portfolios).toEqual([{ id: "x", weights: [0, 1] }]);
  });

  it("rejects weights on assets the data does not have", () => {
    const req = validRequest({ portfolios: [{ id: "x", label: "X", weights: { gold: 1 } }] });
    expect(() => buildEngineSpec(req, history(), "1")).toThrow(/gold/);
  });

  it("uses nominal values and no inflation when not inflation-adjusted", () => {
    const { spec } = buildEngineSpec(validRequest({ inflationAdjusted: false }), assumptions(), "1");
    expect(spec.realReturns).toBe(false);
    expect(spec.inflationMonthly).toBe(0);
  });

  it("passes history for the bootstrap and estimates lognormal parameters from it", () => {
    const req = validRequest({ models: ["bootstrap", "lognormal"], data: { kind: "snapshot", snapshotId: "snap-1" } });
    const inflation = Array.from({ length: 36 }, () => 0.002);
    const { spec, warnings } = buildEngineSpec(req, history(inflation), "1");
    expect(spec.historical?.returns).toHaveLength(36);
    expect(spec.historical?.inflation).toEqual(inflation);
    expect(spec.historical?.blockLength).toBeNull();
    expect(spec.lognormal?.logVol[1]).toBe(0);
    expect(spec.inflationMonthly).toBeCloseTo(geometricMeanRate(inflation), 15);
    expect(warnings.join(" ")).toMatch(/estimated from snap-1 \(2000-01 to 2002-12\)/);
  });

  it("warns when history has no inflation series and a constant rate deflates it", () => {
    const req = validRequest({ models: ["bootstrap"], data: { kind: "snapshot", snapshotId: "snap-1" }, inflationAnnual: 0.03 });
    const { spec, warnings } = buildEngineSpec(req, history(undefined), "1");
    expect(spec.lognormal).toBeNull();
    expect(spec.historical?.inflation).toBeNull();
    expect(spec.inflationMonthly).toBe(annualToMonthlyRate(0.03));
    expect(warnings.join(" ")).toMatch(/no inflation series/);
  });

  it("passes the data's caveats on as warnings, only for assets a portfolio holds", () => {
    const data: ResolvedData = {
      ...(history() as Extract<ResolvedData, { kind: "history" }>),
      caveats: { eq: { label: "Equity", caveats: ["Smoothed series."] }, bd: { label: "Bonds", caveats: ["Bond note."] } },
    };
    const req = validRequest({
      models: ["bootstrap"],
      data: { kind: "snapshot", snapshotId: "snap-1" },
      portfolios: [{ id: "x", label: "X", weights: { eq: 1 } }],
    });
    const { warnings } = buildEngineSpec(req, data, "1");
    expect(warnings).toContain("Equity: Smoothed series.");
    expect(warnings.join(" ")).not.toMatch(/Bond note/);
  });

  it("says the lognormal model uses the data's average inflation rate", () => {
    const req = validRequest({ models: ["lognormal"], data: { kind: "snapshot", snapshotId: "snap-1" } });
    const { warnings } = buildEngineSpec(req, history(Array.from({ length: 36 }, () => 0.002)), "1");
    expect(warnings.join(" ")).toMatch(/average rate \(2\.4% a year\)/);
  });

  it("warns and assumes 2% when inflation-adjusted without any inflation input", () => {
    const { spec, warnings } = buildEngineSpec(validRequest({ inflationAnnual: undefined }), assumptions(), "1");
    expect(spec.inflationMonthly).toBe(annualToMonthlyRate(0.02));
    expect(warnings.join(" ")).toMatch(/2%/);
  });
  it("gives the Student-t model the lognormal parameters and ν", () => {
    const { spec, warnings } = buildEngineSpec(validRequest({ models: ["lognormal", "studentT"] }), assumptions(), "1");
    expect(spec.studentT).toEqual({ ...spec.lognormal, degreesOfFreedom: STUDENT_T_DEGREES_OF_FREEDOM });
    // Explained as an information note on the results page, not as a warning.
    expect(warnings.join(" ")).not.toMatch(/Student-t|degrees of freedom/);
    const alone = buildEngineSpec(validRequest({ models: ["studentT"] }), assumptions(), "1").spec;
    expect(alone.lognormal).toBeNull();
    expect(alone.studentT?.logMean).toEqual(spec.lognormal?.logMean);
  });

  it("passes history for replay and says the windows overlap", () => {
    const req = validRequest({ models: ["replay"], horizonYears: 2, data: { kind: "snapshot", snapshotId: "snap-1" } });
    const { spec, warnings } = buildEngineSpec(req, history(), "1");
    expect(spec.historical?.returns).toHaveLength(36);
    expect(spec.lognormal).toBeNull();
    expect(warnings.join(" ")).toMatch(/Historical replay: 13 overlapping 2-year windows/);
  });

  it("warns that replay is skipped when the history is shorter than the horizon", () => {
    const req = validRequest({ models: ["lognormal", "replay"], horizonYears: 5, data: { kind: "snapshot", snapshotId: "snap-1" } });
    const { warnings } = buildEngineSpec(req, history(), "1");
    expect(warnings.join(" ")).toMatch(/Historical replay was not run: snap-1 covers 3 years \(36 months\), shorter than the 5-year horizon/);
  });
});
