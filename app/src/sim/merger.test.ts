// @vitest-environment node
import { describe, expect, it } from "vitest";
import { BatchMerger, type BatchPayload } from "./merger";

const YEARS = 2;
const BATCH = 3;

/** A batch whose values encode its index, so merge order is visible. */
function batch(index: number, paths = BATCH): BatchPayload {
  return {
    paths,
    terminal: Float64Array.from({ length: paths }, (_, i) => index * 10 + i),
    yearly: Float32Array.from({ length: paths * YEARS }, (_, i) => index * 100 + i),
    maxDrawdown: Float32Array.from({ length: paths }, () => index / 10),
    flags: Uint8Array.from({ length: paths }, () => index),
  };
}

describe("BatchMerger (ADR-004)", () => {
  it("only exposes the contiguous prefix of batches", () => {
    const m = new BatchMerger(8, YEARS, BATCH); // batches of 3, 3, 2
    m.add(1, batch(1));
    expect(m.mergedPaths).toBe(0);
    m.add(0, batch(0));
    expect(m.mergedPaths).toBe(6);
    expect(m.complete).toBe(false);
    m.add(2, batch(2, 2));
    expect(m.mergedPaths).toBe(8);
    expect(m.complete).toBe(true);
  });

  it("produces the same series for any arrival order", () => {
    const inOrder = new BatchMerger(8, YEARS, BATCH);
    [0, 1, 2].forEach((i) => inOrder.add(i, batch(i, i === 2 ? 2 : BATCH)));
    const reversed = new BatchMerger(8, YEARS, BATCH);
    [2, 1, 0].forEach((i) => reversed.add(i, batch(i, i === 2 ? 2 : BATCH)));
    const a = inOrder.series();
    const b = reversed.series();
    expect(Array.from(b.terminal)).toEqual(Array.from(a.terminal));
    expect(Array.from(b.yearly)).toEqual(Array.from(a.yearly));
    expect(Array.from(a.terminal)).toEqual([0, 1, 2, 10, 11, 12, 20, 21]);
  });

  it("series covers only merged paths", () => {
    const m = new BatchMerger(8, YEARS, BATCH);
    m.add(0, batch(0));
    m.add(2, batch(2, 2));
    const s = m.series();
    expect(s.paths).toBe(3);
    expect(s.terminal).toHaveLength(3);
    expect(s.yearly).toHaveLength(3 * YEARS);
  });

  it("rejects duplicates and wrongly sized batches", () => {
    const m = new BatchMerger(8, YEARS, BATCH);
    m.add(0, batch(0));
    expect(() => m.add(0, batch(0))).toThrow(/twice/);
    expect(() => m.add(1, batch(1, 2))).toThrow(/size/);
    expect(() => m.add(5, batch(5))).toThrow(/range/);
  });
});
