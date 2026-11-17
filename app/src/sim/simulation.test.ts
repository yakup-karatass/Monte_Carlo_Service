// @vitest-environment node
// End-to-end through the simulation layer with the real wasm engine in in-process workers.
import { beforeAll, describe, expect, it } from "vitest";
import enginePackage from "../engine-pkg/package.json";
import type { RunRequest, RunResult, Snapshot } from "../contracts/types";
import { SNAPSHOT, fakeDataApi, validRequest } from "./fixtures.testutil";
import { createSimulation } from "./simulation";
import { StatsPool } from "./statsPool";
import { CloningStatsWorker } from "./statsWorker.testutil";
import { initWasmForTests, WasmTestWorker } from "./wasmWorker.testutil";
import { WorkerPool } from "./workerPool";

beforeAll(initWasmForTests);

/** 120 months of synthetic history with inflation, for the bootstrap. */
const LONG_SNAPSHOT: Snapshot = {
  ...SNAPSHOT,
  snapshotId: "long",
  months: Array.from({ length: 120 }, (_, i) => `${2000 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`),
  period: { start: "2000-01", end: "2009-12" },
  assets: SNAPSHOT.assets.map((a, k) => ({
    ...a,
    returns: Array.from({ length: 120 }, (_, i) => Math.round((0.006 + (k === 0 ? 0.04 : 0.01) * Math.sin(i * (0.7 + k))) * 1e6) / 1e6),
  })),
  inflation: { source: SNAPSHOT.inflation!.source, values: Array.from({ length: 120 }, () => 0.002) },
};

function simulation(workers: number, statsWorkers = 0) {
  return createSimulation({
    dataApi: fakeDataApi({}, [SNAPSHOT, LONG_SNAPSHOT]),
    createPool: () => new WorkerPool(() => new WasmTestWorker(), workers),
    ...(statsWorkers > 0 ? { createMetrics: () => new StatsPool(() => new CloningStatsWorker(), statsWorkers) } : {}),
    engineVersion: enginePackage.version,
  });
}

const request = (overrides: Partial<RunRequest> = {}) => validRequest({ pathCount: 20_000, seed: "777", ...overrides });

async function collect(sim: ReturnType<typeof simulation>, req: RunRequest, signal?: AbortSignal) {
  const updates: RunResult[] = [];
  const final = await sim.run(req, (r) => updates.push(r), signal);
  return { updates, final };
}

describe("simulation.run", () => {
  it("returns a final RunResult with metrics, provenance and interim updates", async () => {
    const { updates, final } = await collect(simulation(3), request());
    expect(final.status).toBe("final");
    expect(final.pathsDone).toBe(20_000);
    expect(final.pathsTotal).toBe(20_000);
    const m = final.perPortfolio.p1!.lognormal!;
    expect(m.goalProbability!.value).toBeGreaterThan(0);
    expect(m.goalProbability!.ciLow).toBeLessThan(m.goalProbability!.ciHigh);
    expect(m.yearlyBands).toHaveLength(20);
    expect(m.examplePaths).toHaveLength(200);
    expect(final.totalContributed).toBeCloseTo(10_000 + 300 * 240, 6);
    expect(final.modelAgreement.p1!.metric).toBe("goalProbability");
    expect(final.provenance).toMatchObject({ engineVersion: enginePackage.version, specVersion: "1", seed: "777", pathCount: 20_000, workers: 3 });
    expect(final.provenance.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    const interim = updates.filter((u) => u.status === "interim");
    expect(interim.length).toBeGreaterThanOrEqual(1);
    expect(interim.every((u, i) => i === 0 || u.pathsDone > interim[i - 1]!.pathsDone)).toBe(true);
    expect(updates.at(-1)).toBe(final);
  });

  it("gives bit-identical metrics for 1 and 4 workers (V10, Q4)", async () => {
    const one = (await collect(simulation(1), request())).final;
    const four = (await collect(simulation(4), request())).final;
    expect(JSON.stringify(four.perPortfolio)).toBe(JSON.stringify(one.perPortfolio));
    expect(four.provenance.fingerprint).toBe(one.provenance.fingerprint);
  });

  it("runs both models on a snapshot and reports the bootstrap block length", async () => {
    const req = request({
      models: ["lognormal", "bootstrap"],
      template: "compare",
      goalAmount: undefined,
      portfolios: [
        { id: "a", label: "A", weights: { eq: 0.8, bd: 0.2 } },
        { id: "b", label: "B", weights: { eq: 0.2, bd: 0.8 } },
      ],
      data: { kind: "snapshot", snapshotId: "long" },
    });
    const { final } = await collect(simulation(2), req);
    expect(final.pathsTotal).toBe(80_000);
    expect(Object.keys(final.perPortfolio.a!)).toEqual(["lognormal", "bootstrap"]);
    expect(final.modelAgreement.b!.metric).toBe("lossProbability");
    expect(final.warnings.join(" ")).toMatch(/block length: \d+(\.\d)? months \(automatic/);
    expect(final.bootstrapBlockLength?.method).toBe("automatic");
    expect(final.bootstrapBlockLength!.months).toBeGreaterThan(1);
  });

  it("omits the block length when the bootstrap is not run", async () => {
    const { final } = await collect(simulation(1), request());
    expect(final.bootstrapBlockLength).toBeUndefined();
    expect(final.studentTDegreesOfFreedom).toBeUndefined();
    expect(final.replayWindows).toBeUndefined();
  });

  it("stops on abort and returns a cancelled result", async () => {
    const controller = new AbortController();
    const sim = simulation(2);
    const updates: RunResult[] = [];
    const final = await sim.run(request({ pathCount: 200_000 }), (r) => {
      updates.push(r);
      if (r.status === "interim") controller.abort();
    }, controller.signal);
    expect(final.status).toBe("cancelled");
    expect(final.pathsDone).toBeLessThan(200_000);
  });

  it("rejects an invalid request with the validation messages", async () => {
    await expect(collect(simulation(1), request({ horizonYears: 0 }))).rejects.toThrow(/horizon/i);
    expect(simulation(1).validate(request({ horizonYears: 0 }))).not.toEqual([]);
  });

  it("reports the engine version", async () => {
    expect(await simulation(1).engineVersion()).toBe(enginePackage.version);
  });
  it("gives bit-identical results when statistics run in stats workers", async () => {
    const req = request({ models: ["lognormal", "bootstrap"], data: { kind: "snapshot", snapshotId: "long" } });
    const inProcess = (await collect(simulation(2), req)).final;
    const { updates, final } = await collect(simulation(2, 3), req);
    expect(JSON.stringify(final.perPortfolio)).toBe(JSON.stringify(inProcess.perPortfolio));
    expect(updates.some((u) => u.status === "interim")).toBe(true);
    expect(updates.at(-1)).toBe(final);
  });

  it("runs the Student-t model and historical replay as a stress test", async () => {
    const req = request({ models: ["lognormal", "studentT", "replay"], horizonYears: 5, data: { kind: "snapshot", snapshotId: "long" } });
    const { final } = await collect(simulation(2), req);
    const windows = 120 - 60 + 1;
    expect(final.pathsTotal).toBe(2 * 20_000 + windows);
    expect(final.pathsDone).toBe(final.pathsTotal);
    const byModel = final.perPortfolio.p1!;
    expect(Object.keys(byModel)).toEqual(["lognormal", "studentT", "replay"]);
    expect(byModel.studentT!.terminalMean.method).toBe("mean95-pairs");
    expect(byModel.studentT!.isStressTest).toBeUndefined();
    expect(byModel.replay).toMatchObject({ isStressTest: true, windows });
    expect(final.studentTDegreesOfFreedom).toBe(5);
    expect(final.replayWindows).toBe(windows);
    expect(byModel.replay!.goalProbability!.method).toBe("none-overlapping-windows");
    const agreement = final.modelAgreement.p1!;
    const sampled = [byModel.lognormal!, byModel.studentT!].map((m) => m.goalProbability!.value);
    expect([agreement.min, agreement.max]).toEqual([Math.min(...sampled), Math.max(...sampled)]);
  });

  it("skips replay with a warning when the history is shorter than the horizon", async () => {
    const req = request({ models: ["lognormal", "replay"], data: { kind: "snapshot", snapshotId: "long" } });
    const { final } = await collect(simulation(1), req);
    expect(final.pathsTotal).toBe(20_000);
    expect(Object.keys(final.perPortfolio.p1!)).toEqual(["lognormal"]);
    expect(final.warnings.join(" ")).toMatch(/Historical replay was not run: long covers 10 years/);
  });
});
