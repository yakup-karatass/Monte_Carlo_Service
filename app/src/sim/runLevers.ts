import type { Estimate, LeverResult, LeverSpec, RunRequest, RunResult, SimulationApi } from "../contracts/types";

let nextRun = 1;
let activeController: AbortController | undefined;

/** Re-run the base request around each lever using a shared seed (common random numbers). */
export async function runLevers(
  base: RunRequest,
  levers: LeverSpec[],
  onUpdate: (results: LeverResult[]) => void,
  signal: AbortSignal | undefined,
  pathCount: number | undefined,
  run: SimulationApi["run"],
  validate: SimulationApi["validate"],
): Promise<LeverResult[]> {
  const runId = `levers-${nextRun++}`;
  const controller = new AbortController();
  activeController?.abort();
  activeController = controller;
  const forwardAbort = () => controller.abort();
  signal?.addEventListener("abort", forwardAbort, { once: true });
  if (signal?.aborted) controller.abort();

  const count = pathCount ?? 10_000;
  const req: RunRequest = { ...base, pathCount: count, seed: base.seed ?? "0" };
  const results: LeverResult[] = levers.flatMap(({ id, step }) =>
    (["down", "up"] as const).map((direction) => ({
      runId,
      lever: id,
      direction,
      value: currentValue(base, id) + (direction === "up" ? step : -step),
      status: "pending" as const,
    })),
  );
  const publish = () => {
    if (activeController === controller) onUpdate(results.map((entry) => ({ ...entry })));
  };
  const cancelled = () => controller.signal.aborted;
  try {
    if (count < 1 || count % 2 !== 0) throw new Error("Lever path count must be a positive even number.");
    if (cancelled()) {
      results.forEach((entry) => skip(entry, "Lever run cancelled."));
      publish();
      return results;
    }
    let baseRun: RunResult;
    try {
      baseRun = await run(req, () => undefined, controller.signal);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Baseline run failed.";
      results.forEach((entry) => fail(entry, reason));
      publish();
      return results;
    }
    const baseline = headline(baseRun, req);
    if (!baseline) {
      results.forEach((entry) => fail(entry, "The baseline did not produce a headline metric."));
      publish();
      return results;
    }
    for (const entry of results) {
      if (cancelled()) {
        skip(entry, "Lever run cancelled.");
        publish();
        continue;
      }
      entry.baseline = baseline.estimate;
      entry.metric = baseline.metric;
      const variant = { ...req, [entry.lever]: entry.value } as RunRequest;
      const errors = validate(variant);
      if (errors.length) {
        skip(entry, errors[0]!);
        publish();
        continue;
      }
      try {
        const result = await run(variant, () => undefined, controller.signal);
        if (cancelled() || result.status !== "final") {
          skip(entry, "Lever run cancelled before completion.");
        } else {
          const value = headline(result, variant);
          if (!value) fail(entry, "The run did not produce a headline metric.");
          else {
            entry.metric = value.metric;
            entry.result = value.estimate;
            entry.status = "done";
          }
        }
      } catch (error) {
        fail(entry, error instanceof Error ? error.message : "Lever run failed.");
      }
      publish();
    }
    return results;
  } finally {
    signal?.removeEventListener("abort", forwardAbort);
    if (activeController === controller) activeController = undefined;
  }
}

function currentValue(request: RunRequest, lever: LeverSpec["id"]): number {
  return request[lever] ?? 0;
}

function headline(result: RunResult, request: RunRequest): { metric: "goalProbability" | "terminalMedian"; estimate: Estimate } | undefined {
  const portfolio = request.portfolios[0];
  if (!portfolio) return undefined;
  const models = request.models.filter((model) => model !== "replay");
  for (const model of models) {
    const metrics = result.perPortfolio[portfolio.id]?.[model];
    if (!metrics) continue;
    if (request.goalAmount !== undefined && metrics.goalProbability) {
      return { metric: "goalProbability", estimate: metrics.goalProbability };
    }
    return { metric: "terminalMedian", estimate: metrics.terminalQuantiles.p50 };
  }
  return undefined;
}

function skip(result: LeverResult, reason: string): void {
  result.status = "skipped";
  result.reason = reason;
}

function fail(result: LeverResult, reason: string): void {
  result.status = "failed";
  result.reason = reason;
}
