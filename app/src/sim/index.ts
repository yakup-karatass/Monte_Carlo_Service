// Public entry of the simulation layer: `import { simulation } from "../sim"`.
import type { SimulationApi } from "../contracts/types";
import { data } from "../data";
import enginePackage from "../engine-pkg/package.json";
import { createBrowserStatsWorker, createBrowserWorker, defaultWorkerCount } from "./browserWorker";
import { createSimulation } from "./simulation";
import { StatsPool } from "./statsPool";
import { WorkerPool } from "./workerPool";

export const simulation: SimulationApi = createSimulation({
  dataApi: data,
  createPool: () => new WorkerPool(createBrowserWorker, defaultWorkerCount()),
  // Result statistics run in their own workers, so the main thread stays responsive.
  createMetrics: () => new StatsPool(createBrowserStatsWorker, defaultWorkerCount()),
  // wasm-pack copies the crate version; a Rust test pins it to ENGINE_VERSION,
  // and every worker's reported version is checked against it at run start.
  engineVersion: enginePackage.version,
});
