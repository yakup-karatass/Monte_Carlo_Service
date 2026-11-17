// Where result statistics are computed: in process (tests, fallback) or in stats workers
// (statsPool.ts). Both run computeMetricSet on the same numbers, so results are bit-identical.
import type { MetricSet } from "../contracts/types";
import { computeMetricSet, type MetricContext, type PathSeries } from "./metrics";

export interface MetricsJob {
  series: PathSeries;
  ctx: MetricContext;
}

export interface MetricsRunner {
  /**
   * Metric sets in job order. `detach`: the caller hands over the series buffers (they may be
   * transferred and become unusable); otherwise they are copied first.
   */
  compute(jobs: MetricsJob[], options: { detach: boolean }): Promise<MetricSet[]>;
}

export const inProcessMetrics: MetricsRunner = {
  compute: async (jobs) => jobs.map((j) => computeMetricSet(j.series, j.ctx)),
};
