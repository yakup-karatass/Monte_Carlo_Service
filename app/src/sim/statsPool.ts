// Stats worker pool (ITERATION_2_BACKLOG B): computes result statistics off the main thread,
// one (model, portfolio) per job, jobs spread over up to `size` workers so a final result's
// metric sets are computed in parallel. Workers are created lazily and reused across runs.
// The main thread only copies (interim) or transfers (final) the per-path arrays.
import type { MetricSet } from "../contracts/types";
import type { StatsRequest, StatsResponse } from "../workers/statsProtocol";
import type { PathSeries } from "./metrics";
import type { MetricsJob, MetricsRunner } from "./metricsRunner";

/** The subset of a Worker the pool needs (adapted for browsers in browserWorker.ts). */
export interface StatsWorkerLike {
  send(msg: StatsRequest, transfer: Transferable[]): void;
  listen(onMessage: (msg: StatsResponse) => void, onError: (message: string) => void): void;
  terminate(): void;
}

type Pending = { resolve: (m: MetricSet) => void; reject: (e: Error) => void };

export class StatsPool implements MetricsRunner {
  private readonly workers: StatsWorkerLike[] = [];
  private readonly pending = new Map<number, Pending>();
  private nextId = 0;

  constructor(
    private readonly createWorker: () => StatsWorkerLike,
    private readonly size: number,
  ) {}

  compute(jobs: MetricsJob[], options: { detach: boolean }): Promise<MetricSet[]> {
    return Promise.all(
      jobs.map((job, j) => {
        const series = options.detach ? job.series : copySeries(job.series);
        return this.request(this.worker(j % this.size), { type: "metrics", id: ++this.nextId, series, ctx: job.ctx });
      }),
    );
  }

  private request(worker: StatsWorkerLike, msg: StatsRequest): Promise<MetricSet> {
    return new Promise((resolve, reject) => {
      this.pending.set(msg.id, { resolve, reject });
      const s = msg.series;
      worker.send(msg, [s.terminal.buffer, s.yearly.buffer, s.maxDrawdown.buffer, s.flags.buffer]);
    });
  }

  private worker(index: number): StatsWorkerLike {
    while (this.workers.length <= index) {
      const worker = this.createWorker();
      worker.listen(
        (msg) => this.settle(msg),
        (message) => this.failAll(`A statistics worker failed: ${message}`),
      );
      this.workers.push(worker);
    }
    return this.workers[index]!;
  }

  private settle(msg: StatsResponse): void {
    const p = this.pending.get(msg.id);
    if (!p) return;
    this.pending.delete(msg.id);
    if (msg.type === "error") p.reject(new Error(msg.message));
    else p.resolve(msg.metrics);
  }

  private failAll(message: string): void {
    for (const p of this.pending.values()) p.reject(new Error(message));
    this.pending.clear();
  }
}

/** Exact copies of the arrays (only the paths in view, so the copy is as small as possible). */
function copySeries(s: PathSeries): PathSeries {
  return {
    paths: s.paths,
    years: s.years,
    terminal: s.terminal.slice(),
    yearly: s.yearly.slice(),
    maxDrawdown: s.maxDrawdown.slice(),
    flags: s.flags.slice(),
  };
}
