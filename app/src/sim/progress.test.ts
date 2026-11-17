// @vitest-environment node
import { describe, expect, it } from "vitest";
import { InterimGate } from "./progress";

describe("InterimGate (ADR-007)", () => {
  it("opens after the first 10,000 paths and then at each further 10%", () => {
    const gate = new InterimGate(200_000);
    const opened = [5_000, 10_000, 15_000, 20_000, 39_000, 40_000, 41_000, 100_000, 199_000].filter((d) => gate.passes(d));
    expect(opened).toEqual([10_000, 20_000, 40_000, 100_000, 199_000]);
  });

  it("never opens at completion (the final result is sent instead)", () => {
    const gate = new InterimGate(10_000);
    expect(gate.passes(10_000)).toBe(false);
  });

  it("opens at most once per step when progress jumps", () => {
    const gate = new InterimGate(100_000);
    expect(gate.passes(55_000)).toBe(true);
    expect(gate.passes(59_000)).toBe(false);
    expect(gate.passes(60_000)).toBe(true);
  });
});
