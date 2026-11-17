// @vitest-environment node
import { describe, expect, it } from "vitest";
import { annualToMonthlyRate, arithmeticToMonthlyLog, estimateLogParams, geometricMeanRate } from "./convert";

describe("arithmeticToMonthlyLog (DEVELOPMENT_PLAN §4, V12)", () => {
  it("matches the golden vector shared with the Rust test v12_conversion_golden_vector", () => {
    const { logMean, logVol } = arithmeticToMonthlyLog(0.07, 0.15);
    expect(logMean).toBeCloseTo(0.004827314171, 11);
    expect(logVol).toBeCloseTo(0.04027174034, 11);
  });

  it("reproduces the entered annual mean and volatility exactly (lognormal identities)", () => {
    const a = 0.05;
    const s = 0.2;
    const { logMean, logVol } = arithmeticToMonthlyLog(a, s);
    const mA = 12 * logMean;
    const vA = 12 * logVol * logVol;
    expect(Math.exp(mA + vA / 2)).toBeCloseTo(1 + a, 12);
    expect((1 + a) ** 2 * (Math.exp(vA) - 1)).toBeCloseTo(s * s, 12);
  });

  it("gives zero log volatility for zero volatility", () => {
    expect(arithmeticToMonthlyLog(0.03, 0)).toEqual({ logMean: Math.log1p(0.03) / 12, logVol: 0 });
  });
});

describe("annualToMonthlyRate", () => {
  it("compounds back to the annual rate", () => {
    expect((1 + annualToMonthlyRate(0.025)) ** 12).toBeCloseTo(1.025, 14);
  });
});

describe("geometricMeanRate", () => {
  it("is the constant rate with the same compound growth", () => {
    const rate = geometricMeanRate([0.01, -0.005, 0.002]);
    expect((1 + rate) ** 3).toBeCloseTo(1.01 * 0.995 * 1.002, 14);
  });
});

describe("estimateLogParams", () => {
  it("estimates monthly log means, volatilities and correlations from simple returns", () => {
    const returns = [
      [0.01, 0.02],
      [-0.02, -0.01],
      [0.03, 0.01],
      [0.0, 0.005],
    ];
    const p = estimateLogParams(returns);
    const x = returns.map((r) => r.map((v) => Math.log1p(v)));
    const col = (k: number) => x.map((r) => r[k]!);
    const mean = (v: number[]) => v.reduce((s, y) => s + y, 0) / v.length;
    const sd = (v: number[]) => Math.sqrt(v.reduce((s, y) => s + (y - mean(v)) ** 2, 0) / (v.length - 1));
    expect(p.logMean[0]).toBeCloseTo(mean(col(0)), 14);
    expect(p.logVol[1]).toBeCloseTo(sd(col(1)), 14);
    expect(p.correlation[0]![0]).toBe(1);
    expect(p.correlation[0]![1]).toBe(p.correlation[1]![0]);
    expect(p.correlation[0]![1]).toBeGreaterThan(0.5);
  });

  it("sets correlation to 0 for a constant series instead of NaN", () => {
    const p = estimateLogParams([
      [0.01, 0.02],
      [0.01, -0.01],
      [0.01, 0.03],
    ]);
    expect(p.logVol[0]).toBe(0);
    expect(p.correlation[0]![1]).toBe(0);
  });
});
