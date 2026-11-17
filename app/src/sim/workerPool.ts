// Worker pool (architectural_design §6.3, ADR-003): created lazily, reused across runs.
// Workers pull work: each one gets the next batch from the queue as soon as it finishes one
// (dynamic load balancing). Results are handed over in arrival order; the merger restores
// batch-index order. One run at a time: starting a run cancels the previous one.
import type { BatchJob, BatchResultMessage, FromWorker, ToWorker } from "../workers/protocol";
import type { EngineInfo } from "./engineSpec";

/** The subset of a Worker the pool needs (adapted for browsers in browserWorker.ts). */
export interface WorkerLike {
  send(msg: ToWorker): void;
  listen(onMessage: (msg: FromWorker) => void, onError: (message: string) => void): void;
  terminate(): void;
}

export interface PoolRun {
  specJson: string;
  jobs: BatchJob[];
  /** Called once, with the first worker's engine info. */
  onLoaded(info: EngineInfo): void;
  onBatch(result: BatchResultMessage): void;
  signal?: AbortSignal;
}

export type PoolOutcome = "done" | "cancelled";

type RunHandler = { message(worker: WorkerLike, msg: FromWorker): void; crash(message: string): void; cancel(): void };

export class WorkerPool {
  private workers: WorkerLike[] = [];
  private runCounter = 0;
  private current: RunHandler | undefined;

  constructor(
    private readonly createWorker: () => WorkerLike,
    readonly size: number,
  ) {}

  execute(run: PoolRun): Promise<PoolOutcome> {
    this.current?.cancel();
    const runId = ++this.runCounter;
    const active = this.ensureWorkers(Math.min(this.size, run.jobs.length));

    return new Promise<PoolOutcome>((resolve, reject) => {
      let nextJob = 0;
      let received = 0;
      let loadedReported = false;
      let finished = false;

      const finish = (settle: () => void) => {
        if (finished) return;
        finished = true;
        if (this.current === handler) this.current = undefined;
        run.signal?.removeEventListener("abort", cancel);
        settle();
      };
      const cancel = () => finish(() => resolve("cancelled"));
      const fail = (error: Error) => finish(() => reject(error));
      const dispatch = (worker: WorkerLike) => {
        if (nextJob < run.jobs.length) worker.send({ type: "batch", runId, job: run.jobs[nextJob++]! });
      };

      const handler: RunHandler = {
        message: (worker, msg) => {
          if (finished || msg.runId !== runId) return;
          try {
            if (msg.type === "error") return fail(new Error(msg.message));
            if (msg.type === "loaded") {
              if (!loadedReported) run.onLoaded(msg.info);
              loadedReported = true;
              return dispatch(worker);
            }
            // Dispatch first, so the worker computes while the main thread merges (and may
            // build an interim result).
            dispatch(worker);
            run.onBatch(msg);
            if (++received === run.jobs.length) finish(() => resolve("done"));
          } catch (e) {
            fail(e instanceof Error ? e : new Error(String(e)));
          }
        },
        crash: (message) => {
          this.discardWorkers();
          fail(new Error(`A simulation worker failed: ${message}`));
        },
        cancel,
      };
      this.current = handler;

      if (run.jobs.length === 0) return finish(() => resolve("done"));
      if (run.signal?.aborted) return cancel();
      run.signal?.addEventListener("abort", cancel, { once: true });
      for (const worker of active) worker.send({ type: "load", runId, specJson: run.specJson });
    });
  }

  private ensureWorkers(count: number): WorkerLike[] {
    while (this.workers.length < count) {
      const worker = this.createWorker();
      worker.listen(
        (msg) => this.current?.message(worker, msg),
        (message) => this.current?.crash(message),
      );
      this.workers.push(worker);
    }
    return this.workers.slice(0, count);
  }

  /** After a crash the workers' state is unknown: drop them; the next run creates new ones. */
  private discardWorkers(): void {
    this.workers.forEach((w) => w.terminate());
    this.workers = [];
  }
}
