// Browser adapters: module Web Workers (ADR-003) behind the pools' WorkerLike interfaces.
import type { FromWorker } from "../workers/protocol";
import type { StatsResponse } from "../workers/statsProtocol";
import type { StatsWorkerLike } from "./statsPool";
import type { WorkerLike } from "./workerPool";

export function createBrowserWorker(): WorkerLike {
  const worker = new Worker(new URL("../workers/sim.worker.ts", import.meta.url), { type: "module" });
  return {
    send: (msg) => worker.postMessage(msg),
    listen: (onMessage, onError) => {
      worker.onmessage = (event: MessageEvent<FromWorker>) => onMessage(event.data);
      worker.onerror = (event: ErrorEvent) => {
        event.preventDefault();
        onError(event.message || "the worker script could not be loaded");
      };
      worker.onmessageerror = () => onError("a message from the worker could not be read");
    },
    terminate: () => worker.terminate(),
  };
}

export function createBrowserStatsWorker(): StatsWorkerLike {
  const worker = new Worker(new URL("../workers/stats.worker.ts", import.meta.url), { type: "module" });
  return {
    send: (msg, transfer) => worker.postMessage(msg, transfer),
    listen: (onMessage, onError) => {
      worker.onmessage = (event: MessageEvent<StatsResponse>) => onMessage(event.data);
      worker.onerror = (event: ErrorEvent) => {
        event.preventDefault();
        onError(event.message || "the statistics worker script could not be loaded");
      };
      worker.onmessageerror = () => onError("a message from the statistics worker could not be read");
    },
    terminate: () => worker.terminate(),
  };
}

/** N = hardwareConcurrency − 1, at least 1 (architectural_design §4). */
export function defaultWorkerCount(): number {
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency : 0;
  return Math.max(1, (cores || 2) - 1);
}
