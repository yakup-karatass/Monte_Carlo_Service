// @vitest-environment node
import { describe, expect, it } from "vitest";
import { exactBinomialRanks } from "./stats";

describe("exactBinomialRanks", () => {
  it("matches the textbook n = 20 median interval (x(6), x(15))", () => {
    expect(exactBinomialRanks(20, 0.5)).toEqual([6, 15]);
  });
  it("is close to the normal-approximation ranks at n = 20,000", () => {
    const [l, u] = exactBinomialRanks(20_000, 0.05);
    const spread = 1.96 * Math.sqrt(20_000 * 0.05 * 0.95);
    expect(Math.abs(l - (1000 - spread))).toBeLessThan(3);
    expect(Math.abs(u - (1000 + spread))).toBeLessThan(3);
  });
});
import {
  cvarLower,
  histogram,
  meanInterval,
  orderStatInterval,
  pairEffectiveSize,
  quantileSorted,
  wilsonInterval,
} from "./stats";

const range = (n: number) => Float64Array.from({ length: n }, (_, i) => i);

describe("wilsonInterval (methodology §5.1)", () => {
  it("matches the textbook interval for 50 of 100", () => {
    const e = wilsonInterval(0.5, 100);
    expect(e.value).toBe(0.5);
    expect(e.ciLow).toBeCloseTo(0.4038, 4);
    expect(e.ciHigh).toBeCloseTo(0.5962, 4);
    expect(e.method).toBe("wilson95");
  });

  it("stays inside [0, 1] at 0 events, with upper bound z²/(n+z²)", () => {
    const e = wilsonInterval(0, 1000);
    expect(e.ciLow).toBe(0);
    expect(e.ciHigh).toBeCloseTo(1.96 ** 2 / (1000 + 1.96 ** 2), 12);
  });
});

describe("quantileSorted", () => {
  it("interpolates linearly like NumPy's default", () => {
    const xs = Float64Array.from([1, 2, 3, 4]);
    expect(quantileSorted(xs, 0)).toBe(1);
    expect(quantileSorted(xs, 1)).toBe(4);
    expect(quantileSorted(xs, 0.5)).toBe(2.5);
    expect(quantileSorted(xs, 0.05)).toBeCloseTo(1.15, 12);
  });
});

describe("orderStatInterval (methodology §5.3)", () => {
  it("above EXACT_RANK_MAX uses ranks N·q ± 1.96·√(N·q·(1−q)) rounded outward", () => {
    const e = orderStatInterval(range(40_000), 0.5, 40_000);
    // 20000 ± 196 → ranks 19804 and 20196 (1-based) → values 19803 and 20195.
    expect(e.ciLow).toBe(19803);
    expect(e.ciHigh).toBe(20195);
    expect(e.method).toBe("orderstat95");
  });

  it("at small N uses exact binomial ranks (methodology §5.3)", () => {
    const e = orderStatInterval(range(1000), 0.5, 1000);
    const [l, u] = exactBinomialRanks(1000, 0.5);
    expect(e.ciLow).toBe(l - 1);
    expect(e.ciHigh).toBe(u - 1);
    expect(e.value).toBeCloseTo(499.5, 12);
  });

  it("widens when the effective sample size is smaller than N", () => {
    const narrow = orderStatInterval(range(1000), 0.25, 1000);
    const wide = orderStatInterval(range(1000), 0.25, 500);
    expect(wide.ciHigh - wide.ciLow).toBeGreaterThan(narrow.ciHigh - narrow.ciLow);
  });

  it("clamps ranks to the sample", () => {
    const e = orderStatInterval(range(20), 0.05, 20);
    expect(e.ciLow).toBe(0);
  });
});

describe("meanInterval (methodology §5.2, §4.1)", () => {
  it("is mean ± 1.96·s/√N for independent paths", () => {
    const xs = Float64Array.from([1, 2, 3, 4, 5]);
    const e = meanInterval(xs, false);
    const half = (1.96 * Math.sqrt(2.5)) / Math.sqrt(5);
    expect(e.value).toBe(3);
    expect(e.ciLow).toBeCloseTo(3 - half, 12);
    expect(e.method).toBe("mean95");
  });

  it("uses the N/2 pair averages as samples under antithetic sampling", () => {
    // Pairs (1,5), (2,4), (3,3): every pair average is 3 → zero width.
    const xs = Float64Array.from([1, 5, 2, 4, 3, 3]);
    const e = meanInterval(xs, true);
    expect(e.value).toBe(3);
    expect(e.ciLow).toBe(3);
    expect(e.ciHigh).toBe(3);
    expect(e.method).toBe("mean95-pairs");
  });
});

describe("pairEffectiveSize (antithetic design effect)", () => {
  it("is N/2 when both halves of every pair agree", () => {
    const ind = (i: number) => Math.floor(i / 2) % 2 === 0;
    expect(pairEffectiveSize(ind, 1000)).toBeCloseTo(500, 9);
  });

  it("is capped at 4N when the halves are perfectly opposite", () => {
    const ind = (i: number) => i % 2 === 0;
    expect(pairEffectiveSize(ind, 1000)).toBe(4000);
  });

  it("is N when no path has the event", () => {
    expect(pairEffectiveSize(() => false, 1000)).toBe(1000);
  });
});

describe("cvarLower", () => {
  it("averages the worst ceil(5%) of sorted values", () => {
    const e = cvarLower(range(100), 0.05, 100);
    expect(e.value).toBe(2); // mean of 0..4
    expect(e.ciLow).toBeLessThan(2);
    expect(e.ciHigh).toBeGreaterThan(2);
  });
});

describe("histogram", () => {
  it("counts every value; values above the last edge land in the last bin", () => {
    const xs = Float64Array.from([...Array.from({ length: 999 }, (_, i) => i / 999), 1e9]);
    const h = histogram(xs, 10);
    expect(h.binEdges).toHaveLength(11);
    expect(h.counts.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(h.binEdges[0]).toBe(0);
  });

  it("handles a constant sample", () => {
    const h = histogram(Float64Array.from([5, 5, 5]), 4);
    expect(h.counts.reduce((a, b) => a + b, 0)).toBe(3);
  });
});
