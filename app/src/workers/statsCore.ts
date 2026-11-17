// The stats worker's message handler, independent of the Worker global so it can be tested in Node.
// It runs the same computeMetricSet as the main thread would, on the same numbers, so results
// are bit-identical wherever they are computed.
import { computeMetricSet } from "../sim/metrics";
import type { StatsRequest, StatsResponse } from "./statsProtocol";

export function handleStatsRequest(msg: StatsRequest): StatsResponse {
  // SEC-07: a malformed message gets an error response; this function never throws.
  const isMsg = typeof msg === "object" && msg !== null && typeof msg.id === "number";
  const id = isMsg ? msg.id : -1;
  try {
    if (!isMsg || typeof msg.series !== "object" || msg.series === null || typeof msg.ctx !== "object" || msg.ctx === null) {
      throw new Error("malformed statistics request");
    }
    return { type: "metrics", id, metrics: computeMetricSet(msg.series, msg.ctx) };
  } catch (e) {
    return { type: "error", id, message: e instanceof Error ? e.message : String(e) };
  }
}
