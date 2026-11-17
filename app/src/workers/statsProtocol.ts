// Messages between the main-thread stats pool (app/src/sim/statsPool.ts) and
// app/src/workers/stats.worker.ts. The series buffers are transferred, not copied.
import type { MetricSet } from "../contracts/types";
import type { MetricContext, PathSeries } from "../sim/metrics";

export interface StatsRequest {
  type: "metrics";
  id: number;
  series: PathSeries;
  ctx: MetricContext;
}

export type StatsResponse = { type: "metrics"; id: number; metrics: MetricSet } | { type: "error"; id: number; message: string };
