// Module worker that computes result statistics off the main thread (ITERATION_2_BACKLOG B).
import type { StatsRequest } from "./statsProtocol";
import { handleStatsRequest } from "./statsCore";

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<StatsRequest>) => {
  scope.postMessage(handleStatsRequest(event.data));
};
