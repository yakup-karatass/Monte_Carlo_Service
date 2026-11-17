// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Estimate, MetricSet } from "../contracts/types";
import { modelAgreement } from "./result";

const est = (value: number): Estimate => ({ value, ciLow: value, ciHigh: value, method: "test" });

function metrics(loss: number, goal?: number): MetricSet {
  return {
    goalProbability: goal === undefined ? undefined : est(goal),
    lossProbability: est(loss),
    terminalMean: est(0),
    terminalQuantiles: { p5: est(0), p25: est(0), p50: est(0), p75: est(0), p95: est(0) },
    cvar5: est(0),
    yearlyBands: [],
    maxDrawdownQuantiles: { p50: est(0), p95: est(0) },
    ruinProbability: est(0),
    examplePaths: [],
    terminalHistogram: { binEdges: [], counts: [] },
  };
}

describe("modelAgreement", () => {
  it("gives the goal-probability range across models when there is a goal", () => {
    const a = modelAgreement({ p: { lognormal: metrics(0.1, 0.55), bootstrap: metrics(0.2, 0.61) } }, true);
    expect(a).toEqual({ p: { metric: "goalProbability", min: 0.55, max: 0.61 } });
  });

  it("falls back to the loss probability without a goal", () => {
    const a = modelAgreement({ p: { lognormal: metrics(0.1) }, q: { lognormal: metrics(0.3) } }, false);
    expect(a.q).toEqual({ metric: "lossProbability", min: 0.3, max: 0.3 });
  });

  it("skips portfolios with no results yet", () => {
    expect(modelAgreement({ p: {} }, true)).toEqual({});
  });
  it("leaves stress-test results (replay) out of the range: they are not probabilities", () => {
    const replay = { ...metrics(0.9, 0.95), isStressTest: true, windows: 100 };
    const a = modelAgreement({ p: { lognormal: metrics(0.1, 0.55), replay } }, true);
    expect(a.p).toEqual({ metric: "goalProbability", min: 0.55, max: 0.55 });
    expect(modelAgreement({ p: { replay } }, true)).toEqual({});
  });
});
