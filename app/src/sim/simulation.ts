// SimulationApi factory with injected dependencies (the data module and the worker pool),
// so tests can run it with fakes or in-process wasm workers.
import type { DataApi, SimulationApi } from "../contracts/types";
import { inProcessMetrics, type MetricsRunner } from "./metricsRunner";
import { runSimulation } from "./runSimulation";
import { validateRequest } from "./validate";
import type { WorkerPool } from "./workerPool";

export interface SimulationDeps {
  dataApi: DataApi;
  /** Called on the first run; the pool is then reused (architectural_design §6.3). */
  createPool: () => WorkerPool;
  /** Where statistics are computed; default in process. Called on the first run, then reused. */
  createMetrics?: () => MetricsRunner;
  engineVersion: string;
}

export function createSimulation(deps: SimulationDeps): SimulationApi {
  let pool: WorkerPool | undefined;
  let metrics: MetricsRunner | undefined;
  return {
    run: (request, onUpdate, signal) =>
      runSimulation(request, onUpdate, signal, {
        dataApi: deps.dataApi,
        pool: (pool ??= deps.createPool()),
        engineVersion: deps.engineVersion,
        metrics: (metrics ??= deps.createMetrics?.() ?? inProcessMetrics),
      }),
    engineVersion: async () => deps.engineVersion,
    validate: validateRequest,
  };
}
