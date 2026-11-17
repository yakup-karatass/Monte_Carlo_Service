import { describe, expect, it } from "vitest";
import type { RunResult } from "../../contracts/types";
import { createMockSimulation } from "../mocks/simulation";
import { defaultDraft, toRunRequest } from "../wizard/draft";

describe("mock simulation", () => {
  it("emits interim results with a narrowing interval, then a final one", async () => {
    const sim = createMockSimulation({ roundDelayMs: 0 });
    const request = { ...toRunRequest(defaultDraft("goal")), pathCount: 10_000, horizonYears: 5, seed: "42" };
    const updates: RunResult[] = [];
    const final = await sim.run(request, (r) => updates.push(r));
    expect(final.status).toBe("final");
    expect(final.pathsDone).toBe(10_000);
    expect(updates[0]!.status).toBe("interim");
    const widths = updates.map((u) => {
      const g = u.perPortfolio.p1!.lognormal!.goalProbability!;
      return g.ciHigh - g.ciLow;
    });
    expect(widths[widths.length - 1]!).toBeLessThan(widths[0]!);
    const m = final.perPortfolio.p1!.lognormal!;
    expect(m.yearlyBands).toHaveLength(5);
    expect(m.examplePaths.length).toBeLessThanOrEqual(200);
    expect(m.terminalQuantiles.p5.value).toBeLessThan(m.terminalQuantiles.p95.value);
    expect(final.warnings[0]).toMatch(/Demo engine/);
  });

  it("stops when cancelled", async () => {
    const sim = createMockSimulation({ roundDelayMs: 5 });
    const ac = new AbortController();
    const request = { ...toRunRequest(defaultDraft("goal")), pathCount: 10_000, horizonYears: 3 };
    const result = await sim.run(request, () => ac.abort(), ac.signal);
    expect(result.status).toBe("cancelled");
    expect(result.pathsDone).toBeLessThan(10_000);
  });
});
