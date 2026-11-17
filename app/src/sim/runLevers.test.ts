import { describe, expect, it } from "vitest";
import type { RunRequest, RunResult } from "../contracts/types";
import { runLevers } from "./runLevers";

const base: RunRequest = {
  template: "goal",
  currency: "EUR",
  horizonYears: 10,
  initialAmount: 10_000,
  monthlyContribution: 100,
  goalAmount: 30_000,
  inflationAdjusted: false,
  annualFee: 0,
  rebalancing: "monthly",
  portfolios: [{ id: "p1", label: "One", weights: { eq: 1 } }],
  models: ["lognormal"],
  pathCount: 20_000,
  seed: "123",
  data: { kind: "assumptions", assets: [{ id: "eq", label: "Equity", expectedAnnualReturn: 0.05, annualVolatility: 0.15 }], correlation: [[1]] },
};

function result(value: number): RunResult {
  const estimate = { value, ciLow: value - 0.01, ciHigh: value + 0.01, method: "wilson95" };
  const quantile = { value: 50_000, ciLow: 49_000, ciHigh: 51_000, method: "orderstat95" };
  const metrics = {
    lossProbability: estimate,
    goalProbability: estimate,
    terminalMean: quantile,
    terminalQuantiles: { p5: quantile, p25: quantile, p50: quantile, p75: quantile, p95: quantile },
    cvar5: quantile,
    yearlyBands: [],
    maxDrawdownQuantiles: { p50: estimate, p95: estimate },
    ruinProbability: estimate,
    examplePaths: [],
    terminalHistogram: { binEdges: [], counts: [] },
  };
  return {
    status: "final", pathsDone: 10_000, pathsTotal: 10_000,
    perPortfolio: { p1: { lognormal: metrics } }, modelAgreement: {}, totalContributed: 22_000,
    warnings: [], provenance: {
      engineVersion: "0.3.0", specVersion: "1", data: base.data, seed: "123", pathCount: 10_000,
      fingerprint: "0".repeat(64), createdAt: "2026-01-01T00:00:00.000Z", elapsedMs: 1, workers: 1,
    },
  };
}

const noErrors = () => [];

describe("runLevers", () => {
  it("uses one seed and path count for baseline and each direction", async () => {
    const calls: RunRequest[] = [];
    const updates: Array<Array<{ status: string; direction: string }>> = [];
    const run = async (request: RunRequest) => {
      calls.push(request);
      return result(request.monthlyContribution / 1000);
    };
    const levers = await runLevers(base, [{ id: "monthlyContribution", step: 25 }], (items) => {
      updates.push(items.map(({ status, direction }) => ({ status, direction })));
    }, undefined, undefined, run, noErrors);

    expect(calls.map((r) => r.monthlyContribution)).toEqual([100, 75, 125]);
    expect(calls.every((r) => r.pathCount === 10_000 && r.seed === "123")).toBe(true);
    expect(levers.map((r) => [r.status, r.value, r.baseline?.value])).toEqual([
      ["done", 75, 0.1], ["done", 125, 0.1],
    ]);
    expect(updates.at(-1)?.map((r) => r.status)).toEqual(["done", "done"]);
  });

  it("drops stale updates and aborts an earlier lever run", async () => {
    let releaseFirst!: (value: RunResult) => void;
    let firstCall = true;
    const run = async (_request: RunRequest, _update: (r: RunResult) => void, _signal?: AbortSignal) => {
      if (firstCall) {
        firstCall = false;
        return new Promise<RunResult>((resolve) => { releaseFirst = resolve; });
      }
      return result(0.6);
    };
    const staleUpdates: unknown[] = [];
    const stale = runLevers(base, [{ id: "monthlyContribution", step: 25 }], (items) => staleUpdates.push(items), undefined, 10_000, run, noErrors);
    await Promise.resolve();
    const freshUpdates: unknown[] = [];
    const fresh = runLevers(base, [{ id: "monthlyContribution", step: 25 }], (items) => freshUpdates.push(items), undefined, 10_000, run, noErrors);
    await fresh;
    releaseFirst(result(0.5));
    await stale;

    expect(staleUpdates).toEqual([]);
    expect(freshUpdates.length).toBeGreaterThan(0);
  });

  it("cancels all pending work from the supplied signal", async () => {
    const controller = new AbortController();
    let calls = 0;
    const run = async (_request: RunRequest, _update: (r: RunResult) => void, _signal?: AbortSignal) => {
      calls++;
      if (calls === 1) {
        controller.abort();
        return result(0.5);
      }
      return result(0.6);
    };
    const results = await runLevers(base, [{ id: "monthlyContribution", step: 25 }], () => undefined, controller.signal, 10_000, run, noErrors);
    expect(calls).toBe(1);
    expect(results.every((r) => r.status === "skipped")).toBe(true);
  });
});
