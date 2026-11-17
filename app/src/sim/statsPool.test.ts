// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { PathSeries } from "./metrics";
import { inProcessMetrics, type MetricsJob } from "./metricsRunner";
import { StatsPool } from "./statsPool";
import { CloningStatsWorker } from "./statsWorker.testutil";

function job(n: number, seed: number, antithetic = false): MetricsJob {
  let s = seed;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const years = 5;
  const series: PathSeries = {
    paths: n,
    years,
    terminal: Float64Array.from({ length: n }, () => 1000 * Math.exp(rnd())),
    yearly: Float32Array.from({ length: n * years }, () => 1000 * rnd()),
    maxDrawdown: Float32Array.from({ length: n }, () => rnd()),
    flags: Uint8Array.from({ length: n }, () => (rnd() < 0.4 ? 1 : 0)),
  };
  return { series, ctx: { goalAmount: 1500, totalContributed: 1200, antithetic, final: true, stressTest: false } };
}

describe("StatsPool", () => {
  it("gives bit-identical metric sets to the in-process computation, in job order", async () => {
    const jobs = [job(3000, 1), job(2000, 2, true), job(1000, 3)];
    const expected = await inProcessMetrics.compute(jobs, { detach: false });
    const workers: CloningStatsWorker[] = [];
    const pool = new StatsPool(() => {
      const w = new CloningStatsWorker();
      workers.push(w);
      return w;
    }, 2);
    const got = await pool.compute(jobs, { detach: false });
    expect(JSON.stringify(got)).toBe(JSON.stringify(expected));
    expect(workers.map((w) => w.received)).toEqual([2, 1]);
  });

  it("copies the series unless the caller detaches them", async () => {
    const pool = new StatsPool(() => new CloningStatsWorker(), 1);
    const kept = job(1000, 4);
    await pool.compute([kept], { detach: false });
    expect(kept.series.terminal.length).toBe(1000);
    const handedOver = job(1000, 5);
    await pool.compute([handedOver], { detach: true });
    expect(handedOver.series.terminal.length).toBe(0); // transferred
  });

  it("reuses its workers across calls", async () => {
    let created = 0;
    const pool = new StatsPool(() => (created++, new CloningStatsWorker()), 2);
    await pool.compute([job(1000, 6)], { detach: false });
    await pool.compute([job(1000, 7), job(1000, 8)], { detach: false });
    expect(created).toBe(2);
  });

  it("rejects with the worker's error message", async () => {
    const pool = new StatsPool(() => new CloningStatsWorker("boom"), 1);
    await expect(pool.compute([job(1000, 9)], { detach: false })).rejects.toThrow(/boom/);
  });
});
