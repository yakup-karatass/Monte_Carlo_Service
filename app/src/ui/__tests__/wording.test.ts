import { describe, expect, it } from "vitest";
import { agreementText, FORBIDDEN_PHRASES, goalHeadline, lossHeadline, probDigits, rangeText, DISCLAIMER } from "../lib/wording";

const est = (value: number, half: number) => ({ value, ciLow: value - half, ciHigh: value + half, method: "wilson95" });

describe("headline wording", () => {
  it("states the goal probability in plain words with its range", () => {
    const h = goalHeadline(est(0.412, 0.003), 150000, "EUR", 15, false);
    // Iteration 3 CORE-2 (ITERATION_3_PLAN.md): the headline figure is a whole percent; the interval keeps its precision.
    expect(h.figure).toBe("41%");
    expect(h.sentence).toMatch(/of simulated paths reach .*150\W?000 within 15 years, under these assumptions\./);
    expect(h.interval).toBe("The simulation puts this between 40.9% and 41.5%.");
    expect(h.outOf100).toBe(41);
  });

  it("marks interim figures as provisional", () => {
    const h = goalHeadline(est(0.4, 0.02), 1000, "USD", 1, true);
    expect(h.interval).toMatch(/^So far/);
    expect(h.sentence).toMatch(/within 1 year,/);
  });

  it("uses whole percent when the interval is wide", () => {
    expect(probDigits(est(0.41, 0.03))).toBe(0);
    expect(probDigits(est(0.41, 0.003))).toBe(1);
  });

  it("falls back to the loss probability without a goal", () => {
    const h = lossHeadline(est(0.08, 0.002), 92000, "EUR", 15, false);
    expect(h.sentence).toMatch(/end below the .*92\W?000 paid in over 15 years, under these assumptions/);
  });

  it("keeps the two ends of a range distinguishable near zero", () => {
    expect(rangeText({ value: 0, ciLow: 0, ciHigh: 0.0000384, method: "wilson95" })).toBe("between 0.000% and 0.004%");
    expect(rangeText(est(0.412, 0.003))).toBe("between 40.9% and 41.5%");
  });

  it("describes model agreement as a range", () => {
    expect(agreementText(0.52, 0.58, "goalProbability", 2)).toMatch(/roughly 52% to 58%/);
    expect(agreementText(0.5, 0.5, "goalProbability", 2)).toMatch(/Both models give about 50%/);
  });

  it("never uses advice or certainty wording", () => {
    const samples = [
      DISCLAIMER,
      goalHeadline(est(0.5, 0.01), 1, "EUR", 2, true).sentence,
      lossHeadline(est(0.5, 0.01), 1, "EUR", 2, false).sentence,
      agreementText(0.4, 0.6, "lossProbability", 2),
    ];
    for (const s of samples) for (const re of FORBIDDEN_PHRASES) expect(s).not.toMatch(re);
  });
});
