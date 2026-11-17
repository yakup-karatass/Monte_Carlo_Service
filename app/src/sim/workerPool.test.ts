// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { BatchJob, BatchResultMessage, FromWorker, ToWorker } from "../workers/protocol";
import type { EngineInfo } from "./engineSpec";
import { WorkerPool, type WorkerLike } from "./workerPool";

const INFO: EngineInfo = {
  engineVersion: "0.1.0", specVersion: "1", batchCount: 1, totalContributed: 0, blockLength: null, blockLengthMethod: null,
  replayWindows: 0, historyMonths: 0, degreesOfFreedom: null,
};

/** An asynchronous in-process worker; `behaviour` can make it fail. */
class FakeWorker implements WorkerLike {
  static created = 0;
  sent: ToWorker[] = [];
  private onMessage: (m: FromWorker) => void = () => {};
  private onError: (m: string) => void = () => {};
  constructor(private readonly behaviour: "ok" | "error-on-batch" | "crash" = "ok") {
    FakeWorker.created++;
  }
  listen(onMessage: (m: FromWorker) => void, onError: (m: string) => void) {
    this.onMessage = onMessage;
    this.onError = onError;
  }
  send(msg: ToWorker) {
    this.sent.push(msg);
    setTimeout(() => {
      if (msg.type === "load") return this.onMessage({ type: "loaded", runId: msg.runId, info: INFO });
      if (this.behaviour === "crash") return this.onError("boom");
      if (this.behaviour === "error-on-batch") return this.onMessage({ type: "error", runId: msg.runId, message: "bad batch" });
      this.onMessage(result(msg.runId, msg.job));
    }, 0);
  }
  terminate() {}
}

function result(runId: number, job: BatchJob): BatchResultMessage {
  return {
    type: "batch", runId, job, paths: 1,
    terminal: new Float64Array(1), yearly: new Float32Array(1), maxDrawdown: new Float32Array(1), flags: new Uint8Array(1),
  };
}

const jobs = (n: number): BatchJob[] => Array.from({ length: n }, (_, i) => ({ model: "lognormal", portfolioIndex: 0, batchIndex: i }));

describe("WorkerPool", () => {
  it("runs every job exactly once across the workers and reports the engine info once", async () => {
    const workers: FakeWorker[] = [];
    const pool = new WorkerPool(() => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    }, 3);
    const seen: number[] = [];
    let loaded = 0;
    const outcome = await pool.execute({ specJson: "{}", jobs: jobs(10), onLoaded: () => loaded++, onBatch: (r) => seen.push(r.job.batchIndex) });
    expect(outcome).toBe("done");
    expect(seen.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(loaded).toBe(1);
    expect(workers).toHaveLength(3);
    expect(workers.every((w) => w.sent.some((m) => m.type === "batch"))).toBe(true);
  });

  it("uses no more workers than jobs and reuses workers across runs", async () => {
    FakeWorker.created = 0;
    const pool = new WorkerPool(() => new FakeWorker(), 4);
    await pool.execute({ specJson: "{}", jobs: jobs(2), onLoaded: () => {}, onBatch: () => {} });
    expect(FakeWorker.created).toBe(2);
    await pool.execute({ specJson: "{}", jobs: jobs(8), onLoaded: () => {}, onBatch: () => {} });
    expect(FakeWorker.created).toBe(4);
  });

  it("stops dispatching and resolves 'cancelled' on abort", async () => {
    const pool = new WorkerPool(() => new FakeWorker(), 1);
    const controller = new AbortController();
    let batches = 0;
    const outcome = await pool.execute({
      specJson: "{}", jobs: jobs(100), signal: controller.signal, onLoaded: () => {},
      onBatch: () => {
        if (++batches === 3) controller.abort();
      },
    });
    expect(outcome).toBe("cancelled");
    await new Promise((r) => setTimeout(r, 10));
    expect(batches).toBe(3);
  });

  it("cancels the previous run when a new one starts", async () => {
    const pool = new WorkerPool(() => new FakeWorker(), 1);
    const first = pool.execute({ specJson: "{}", jobs: jobs(50), onLoaded: () => {}, onBatch: () => {} });
    const second = pool.execute({ specJson: "{}", jobs: jobs(2), onLoaded: () => {}, onBatch: () => {} });
    expect(await first).toBe("cancelled");
    expect(await second).toBe("done");
  });

  it("rejects with the worker's message when a batch fails", async () => {
    const pool = new WorkerPool(() => new FakeWorker("error-on-batch"), 2);
    await expect(pool.execute({ specJson: "{}", jobs: jobs(4), onLoaded: () => {}, onBatch: () => {} })).rejects.toThrow("bad batch");
  });

  it("rejects and recreates workers after a worker crash", async () => {
    FakeWorker.created = 0;
    let behaviour: "crash" | "ok" = "crash";
    const pool = new WorkerPool(() => new FakeWorker(behaviour), 1);
    await expect(pool.execute({ specJson: "{}", jobs: jobs(1), onLoaded: () => {}, onBatch: () => {} })).rejects.toThrow(/worker failed: boom/);
    behaviour = "ok";
    expect(await pool.execute({ specJson: "{}", jobs: jobs(1), onLoaded: () => {}, onBatch: () => {} })).toBe("done");
    expect(FakeWorker.created).toBe(2);
  });

  it("hands the worker its next job before processing a result (workers stay busy)", async () => {
    const workers: FakeWorker[] = [];
    const pool = new WorkerPool(() => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    }, 1);
    const sentBeforeHandling: number[] = [];
    await pool.execute({
      specJson: "{}", jobs: jobs(3), onLoaded: () => {},
      onBatch: () => sentBeforeHandling.push(workers[0]!.sent.filter((m) => m.type === "batch").length),
    });
    expect(sentBeforeHandling).toEqual([2, 3, 3]);
  });

  it("rejects when the batch handler throws", async () => {
    const pool = new WorkerPool(() => new FakeWorker(), 1);
    await expect(
      pool.execute({ specJson: "{}", jobs: jobs(2), onLoaded: () => {}, onBatch: () => { throw new Error("merge failed"); } }),
    ).rejects.toThrow("merge failed");
  });
});
