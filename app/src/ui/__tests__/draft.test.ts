import { describe, expect, it } from "vitest";
import { beginnerDraft, defaultDraft, stepErrors, stepWarnings, toRunRequest, fromRunRequest, weightSum, activeAssets } from "../wizard/draft";
import type { PresetSet } from "../../contracts/types";
import { addAsset, reconcile, removeAsset } from "../wizard/reconcile";
import { normaliseWeights } from "../wizard/PortfoliosStep";
// The real request validator (app/src/sim), the one the Review step calls through services.simulation.validate.
import { validateRequest } from "../../sim/validate";

describe("wizard validation", () => {
  it("accepts the default draft", () => {
    expect(stepErrors(defaultDraft("goal"), "review")).toEqual({});
  });

  it("requires a goal for the goal template but not for compare", () => {
    const goal = { ...defaultDraft("goal"), goalAmount: "" };
    expect(stepErrors(goal, "plan").goalAmount).toMatch(/amount you want to reach/);
    const compare = { ...defaultDraft("compare"), goalAmount: "" };
    expect(stepErrors(compare, "plan").goalAmount).toBeUndefined();
  });

  it("rejects horizons outside 1..50 and non-integers", () => {
    for (const h of ["0", "51", "2.5", "", "abc"]) {
      expect(stepErrors({ ...defaultDraft(), horizonYears: h }, "plan").horizonYears).toBeDefined();
    }
    expect(stepErrors({ ...defaultDraft(), horizonYears: "50" }, "plan").horizonYears).toBeUndefined();
  });

  it("needs something invested", () => {
    const d = { ...defaultDraft(), initialAmount: "0", monthlyContribution: "0" };
    expect(stepErrors(d, "plan").monthlyContribution).toBeDefined();
  });

  it("warns, without blocking, about implausible asset assumptions", () => {
    const d = defaultDraft();
    d.assets[0] = { ...d.assets[0]!, expectedReturnPct: "20", volatilityPct: "45" };
    expect(stepErrors(d, "assets")).toEqual({});
    const w = stepWarnings(d, "assets");
    expect(w["asset-0-return"]).toMatch(/high/);
    expect(w["asset-0-vol"]).toMatch(/volatile/);
  });

  it("blocks an inconsistent correlation table", () => {
    const d = defaultDraft();
    d.correlation = [
      ["1", "0.9", "-0.9"],
      ["0.9", "1", "0.9"],
      ["-0.9", "0.9", "1"],
    ];
    expect(stepErrors(d, "assets").correlation).toMatch(/cannot all be true/);
  });

  it("does not allow the bootstrap with entered assumptions", () => {
    const d = { ...defaultDraft(), models: ["lognormal", "bootstrap"] as const };
    expect(stepErrors({ ...d, models: [...d.models] }, "options").models).toMatch(/historical data/);
    expect(reconcile({ ...d, models: [...d.models] }).models).toEqual(["lognormal"]);
  });

  it("allows Student-t with entered assumptions but not the historical replay", () => {
    const t = { ...defaultDraft(), models: ["lognormal" as const, "studentT" as const] };
    expect(stepErrors(t, "options").models).toBeUndefined();
    const r = { ...defaultDraft(), models: ["lognormal" as const, "replay" as const] };
    expect(stepErrors(r, "options").models).toMatch(/historical replay need historical data/);
    expect(reconcile(r).models).toEqual(["lognormal"]);
    expect(reconcile({ ...r, models: ["replay"] }).models).toEqual(["lognormal"]);
    const snap = { ...r, dataMode: "snapshot" as const, snapshotId: "s", snapshotAssets: [{ id: "a", label: "A" }] };
    expect(reconcile(snap).models).toEqual(["lognormal", "replay"]);
  });

  it("validates the yearly rise of the monthly amount", () => {
    for (const bad of ["abc", "-60", "150"]) {
      expect(stepErrors({ ...defaultDraft(), contributionGrowthPct: bad }, "options").contributionGrowthPct).toBeDefined();
    }
    for (const ok of ["0", "", "2.5", "-3"]) {
      expect(stepErrors({ ...defaultDraft(), contributionGrowthPct: ok }, "options").contributionGrowthPct).toBeUndefined();
    }
    expect(stepWarnings({ ...defaultDraft(), contributionGrowthPct: "15" }, "options").contributionGrowthPct).toMatch(/doubles/);
  });
});

describe("portfolio weights", () => {
  it("must add up to 100%", () => {
    const d = defaultDraft();
    d.portfolios[0] = { ...d.portfolios[0]!, weights: { equity: "60", bonds: "30", cash: "0" } };
    const e = stepErrors(d, "portfolios");
    expect(e["portfolio-0-sum"]).toBe("The weights add up to 90%. They must add up to 100%.");
    expect(weightSum(d.portfolios[0]!, activeAssets(d))).toBe(90);
  });

  it("accepts decimal weights that add up to 100", () => {
    const d = defaultDraft();
    d.portfolios[0] = { ...d.portfolios[0]!, weights: { equity: "33.33", bonds: "33.33", cash: "33.34" } };
    expect(stepErrors(d, "portfolios")["portfolio-0-sum"]).toBeUndefined();
  });

  it("scales weights to exactly 100", () => {
    const d = defaultDraft();
    const p = normaliseWeights({ ...d.portfolios[0]!, weights: { equity: "1", bonds: "1", cash: "1" } }, activeAssets(d));
    expect(weightSum(p, activeAssets(d))).toBeCloseTo(100, 10);
    const zero = normaliseWeights({ ...d.portfolios[0]!, weights: { equity: "0", bonds: "0", cash: "0" } }, activeAssets(d));
    expect(weightSum(zero, activeAssets(d))).toBeCloseTo(100, 10);
  });

  it("carries shares over by position when the asset list is replaced", () => {
    const d = reconcile({
      ...defaultDraft(),
      dataMode: "snapshot",
      snapshotId: "s",
      snapshotAssets: [
        { id: "eq", label: "Equity" },
        { id: "bd", label: "Bonds" },
      ],
    });
    expect(d.portfolios[0]!.weights).toEqual({ eq: "60", bd: "40" });
    expect(weightSum(d.portfolios[0]!, activeAssets(d))).toBe(100);
  });

  it("keeps portfolios in step with added and removed assets", () => {
    let d = addAsset(defaultDraft());
    const added = d.assets[3]!.id;
    expect(d.portfolios.every((p) => p.weights[added] === "0")).toBe(true);
    expect(d.correlation).toHaveLength(4);
    d = removeAsset(d, 0);
    expect(d.portfolios.every((p) => !("equity" in p.weights))).toBe(true);
    expect(d.correlation.every((r) => r.length === 3)).toBe(true);
  });
});

describe("request building", () => {
  it("builds a contract request that passes engine-side validation", () => {
    const r = toRunRequest(defaultDraft("compare"));
    expect(r.portfolios).toHaveLength(3);
    for (const p of r.portfolios) expect(Object.values(p.weights).reduce((s, w) => s + w, 0)).toBeCloseTo(1, 9);
    expect(r.data.kind).toBe("assumptions");
    expect(r.goalAmount).toBeUndefined();
    expect(r.inflationAnnual).toBeCloseTo(0.02);
    expect(r.annualFee).toBeCloseTo(0.002);
    expect(validateRequest(r)).toEqual([]);
  });

  it("keeps real presets in today's money without applying a second inflation adjustment", () => {
    const presets: PresetSet = {
      schemaVersion: 1,
      snapshotId: "history-100y",
      method: "Percentiles of real 20-year historical periods.",
      disclosure: "US history only; other markets differ.",
      basis: "real",
      assets: [
        { kind: "stocks", sourceAssetId: "eq", label: "Stocks", levels: { cautious: { expectedAnnualReturn: 0.04, annualVolatility: 0.18, explanation: "Low range" }, middle: { expectedAnnualReturn: 0.07, annualVolatility: 0.18, explanation: "Middle range" }, hopeful: { expectedAnnualReturn: 0.1, annualVolatility: 0.18, explanation: "High range" } } },
        { kind: "bonds", sourceAssetId: "bd", label: "Bonds", levels: { cautious: { expectedAnnualReturn: 0.01, annualVolatility: 0.06, explanation: "Low range" }, middle: { expectedAnnualReturn: 0.03, annualVolatility: 0.06, explanation: "Middle range" }, hopeful: { expectedAnnualReturn: 0.05, annualVolatility: 0.06, explanation: "High range" } } },
        { kind: "cash", sourceAssetId: "cash", label: "Cash", levels: { cautious: { expectedAnnualReturn: -0.01, annualVolatility: 0.01, explanation: "Low range" }, middle: { expectedAnnualReturn: 0.005, annualVolatility: 0.01, explanation: "Middle range" }, hopeful: { expectedAnnualReturn: 0.02, annualVolatility: 0.01, explanation: "High range" } } },
      ],
      correlation: [[1, 0.2, 0.1], [0.2, 1, 0.3], [0.1, 0.3, 1]],
      checksumSha256: "0".repeat(64),
    };
    const request = toRunRequest({ ...beginnerDraft(), presets });
    expect(request.inflationAdjusted).toBe(true);
    expect(request.inflationAnnual).toBe(0);
    expect(request.data.kind).toBe("assumptions");
    if (request.data.kind === "assumptions") {
      expect(request.data.assets[0]?.expectedAnnualReturn).toBe(0.07);
      expect(request.data.assets[0]?.source).toContain("history-100y");
    }
    expect(validateRequest(request)).toEqual([]);
  });

  it("round-trips through a saved request", () => {
    const r = toRunRequest(defaultDraft("goal"));
    expect(toRunRequest(fromRunRequest(r))).toEqual(r);
  });

  it("sends the contribution growth as a decimal, and only when it is not zero", () => {
    expect(toRunRequest(defaultDraft("goal")).contributionGrowth).toBeUndefined();
    const r = toRunRequest({ ...defaultDraft("goal"), contributionGrowthPct: "2.5" });
    expect(r.contributionGrowth).toBeCloseTo(0.025, 12);
    expect(validateRequest(r)).toEqual([]);
    expect(toRunRequest(fromRunRequest(r))).toEqual(r);
  });
});
