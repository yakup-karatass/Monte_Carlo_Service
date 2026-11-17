// Browser check of app/src/sim: module workers load the wasm engine via Vite, a 100,000-path
// 30-year run completes, interim results arrive, 1-worker and N-worker runs agree, and the
// bundled snapshot works with the bootstrap. Results are written to #out as JSON.
import type { RunRequest, RunResult } from "../../app/src/contracts/types";
import { data } from "../../app/src/data";
import { simulation } from "../../app/src/sim";
import { createBrowserWorker, defaultWorkerCount } from "../../app/src/sim/browserWorker";
import { createSimulation } from "../../app/src/sim/simulation";
import { WorkerPool } from "../../app/src/sim/workerPool";

const out = document.getElementById("out")!;

const request: RunRequest = {
  template: "goal",
  currency: "EUR",
  horizonYears: 30,
  initialAmount: 10_000,
  monthlyContribution: 500,
  contributionGrowth: 0.02,
  goalAmount: 400_000,
  inflationAdjusted: true,
  inflationAnnual: 0.02,
  annualFee: 0.002,
  rebalancing: "monthly",
  portfolios: [{ id: "p", label: "60/30/10", weights: { eq: 0.6, bd: 0.3, cash: 0.1 } }],
  models: ["lognormal"],
  pathCount: 100_000,
  seed: "2026",
  data: {
    kind: "assumptions",
    assets: [
      { id: "eq", label: "Equities", expectedAnnualReturn: 0.07, annualVolatility: 0.16 },
      { id: "bd", label: "Bonds", expectedAnnualReturn: 0.03, annualVolatility: 0.06 },
      { id: "cash", label: "Cash", expectedAnnualReturn: 0.02, annualVolatility: 0.01 },
    ],
    correlation: [
      [1, 0.2, 0],
      [0.2, 1, 0.3],
      [0, 0.3, 1],
    ],
  },
};

/** Longest gap between 5 ms timer ticks while `run` is busy: how long the main thread was blocked. */
async function timed(label: string, run: () => Promise<{ final: RunResult; firstInterimMs: number | null }>) {
  let last = performance.now();
  let longestBlockMs = 0;
  const ticker = setInterval(() => {
    const now = performance.now();
    longestBlockMs = Math.max(longestBlockMs, now - last);
    last = now;
  }, 5);
  const t0 = performance.now();
  const { final, firstInterimMs } = await run();
  clearInterval(ticker);
  return { label, totalMs: Math.round(performance.now() - t0), firstInterimMs, longestBlockMs: Math.round(longestBlockMs), final };
}

function runWith(sim: typeof simulation, req: RunRequest) {
  return async () => {
    const t0 = performance.now();
    let firstInterimMs: number | null = null;
    const final = await sim.run(req, (r) => {
      if (r.status === "interim" && firstInterimMs === null) firstInterimMs = Math.round(performance.now() - t0);
    });
    return { final, firstInterimMs };
  };
}

async function main() {
  const report: Record<string, unknown> = { hardwareConcurrency: navigator.hardwareConcurrency };
  const warm = await timed("warm-up (pool + wasm start)", runWith(simulation, { ...request, pathCount: 2_000 }));
  report.warmupMs = warm.totalMs;

  const pooled = await timed("lognormal 100k x 30y x 3 assets, default pool", runWith(simulation, request));
  const single = createSimulation({ dataApi: data, createPool: () => new WorkerPool(createBrowserWorker, 1), engineVersion: await simulation.engineVersion() });
  await single.run({ ...request, pathCount: 2_000 }, () => {});
  const one = await timed("same, 1 worker", runWith(single, request));
  const m = pooled.final.perPortfolio.p!.lognormal!;
  report.pooled = {
    totalMs: pooled.totalMs, firstInterimMs: pooled.firstInterimMs, longestMainThreadBlockMs: pooled.longestBlockMs,
    workers: pooled.final.provenance.workers,
  };
  // Before (iteration 1): statistics on the main thread. Same pool size, in-process metrics.
  const mainThreadStats = createSimulation({
    dataApi: data, engineVersion: await simulation.engineVersion(),
    createPool: () => new WorkerPool(createBrowserWorker, defaultWorkerCount()),
  });
  await mainThreadStats.run({ ...request, pathCount: 2_000 }, () => {});
  const before = await timed("same, statistics on the main thread", runWith(mainThreadStats, request));
  report.statsOnMainThread = { totalMs: before.totalMs, firstInterimMs: before.firstInterimMs, longestMainThreadBlockMs: before.longestBlockMs };
  report.identicalWithStatsWorkers = JSON.stringify(before.final.perPortfolio) === JSON.stringify(pooled.final.perPortfolio);

  report.oneWorker = { totalMs: one.totalMs, firstInterimMs: one.firstInterimMs };
  report.identicalAcrossWorkerCounts = JSON.stringify(one.final.perPortfolio) === JSON.stringify(pooled.final.perPortfolio);
  report.goalProbability = m.goalProbability;
  report.terminalMedian = m.terminalQuantiles.p50;
  report.fingerprint = pooled.final.provenance.fingerprint;

  const snapshots = await data.listSnapshots();
  const snap = snapshots.find((s) => s.status === "current");
  if (snap) {
    const ids = snap.assets.map((a) => a.id);
    const both = await timed("snapshot, both models", runWith(simulation, {
      ...request,
      models: ["lognormal", "bootstrap"],
      portfolios: [{ id: "p", label: "Snapshot mix", weights: Object.fromEntries(ids.map((id) => [id, 1 / ids.length])) }],
      data: { kind: "snapshot", snapshotId: snap.snapshotId },
    }));
    report.snapshotBothModels = {
      totalMs: both.totalMs,
      warnings: both.final.warnings,
      modelAgreement: both.final.modelAgreement,
    };
  }
  out.textContent = JSON.stringify(report, null, 2);
  out.dataset.done = "true";
}

main().catch((e: unknown) => {
  out.textContent = `ERROR: ${e instanceof Error ? e.stack ?? e.message : String(e)}`;
  out.dataset.done = "true";
});
