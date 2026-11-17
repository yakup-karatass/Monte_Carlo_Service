// Messages between the main-thread worker pool (app/src/sim/workerPool.ts) and
// app/src/workers/sim.worker.ts. Every message carries the run id, so results of a
// cancelled run are recognised and dropped.
import type { ModelId } from "../contracts/types";
import type { EngineInfo } from "../sim/engineSpec";

export type ToWorker =
  /** Load the spec for a run (once per run, ADR-005). */
  | { type: "load"; runId: number; specJson: string }
  | { type: "batch"; runId: number; job: BatchJob };

export interface BatchJob {
  model: ModelId;
  portfolioIndex: number;
  batchIndex: number;
}

/** Per-path summaries of one batch (architectural_design §7.2); buffers are transferred. */
export interface BatchResultMessage {
  type: "batch";
  runId: number;
  job: BatchJob;
  paths: number;
  terminal: Float64Array;
  yearly: Float32Array;
  maxDrawdown: Float32Array;
  flags: Uint8Array;
}

export type FromWorker =
  | { type: "loaded"; runId: number; info: EngineInfo }
  | BatchResultMessage
  | { type: "error"; runId: number; message: string };
