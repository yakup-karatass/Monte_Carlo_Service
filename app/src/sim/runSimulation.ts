// One run, in the order of architectural_design §8:
// validate → resolve data → choose seed → build EngineSpec → workers run batches →
// ordered merge → interim results every ~10% → final (or cancelled) result with fingerprint.
// Statistics are computed by the MetricsRunner (stats workers in the browser), so the main
// thread only merges. At most one interim result is computed at a time; a gate point reached
// while one is in flight is skipped, and the final result waits for it, so updates stay in order.
import type { DataApi, RunRequest, RunResult } from "../contracts/types";
import { buildEngineSpec } from "./buildSpec";
import type { EngineInfo } from "./engineSpec";
import { runFingerprint } from "./fingerprint";
import type { MetricsRunner } from "./metricsRunner";
import { InterimGate } from "./progress";
import { resolveData } from "./resolveData";
import { RunState } from "./runState";
import { chooseSeed } from "./seed";
import { validateRequest } from "./validate";
import type { WorkerPool } from "./workerPool";

export interface RunDeps {
  dataApi: DataApi;
  pool: WorkerPool;
  /** Version of the bundled engine; every worker must report the same. */
  engineVersion: string;
  metrics: MetricsRunner;
}

export async function runSimulation(
  request: RunRequest,
  onUpdate: (result: RunResult) => void,
  signal: AbortSignal | undefined,
  deps: RunDeps,
): Promise<RunResult> {
  const errors = validateRequest(request);
  if (errors.length > 0) throw new Error(errors.join(" "));
  const startedAt = performance.now();
  const createdAt = new Date().toISOString();

  const data = await resolveData(request.data, deps.dataApi);
  const seed = chooseSeed(request.seed);
  const { spec, warnings } = buildEngineSpec(request, data, seed);
  const fingerprint = await runFingerprint({ request, seed, engineVersion: deps.engineVersion });
  const state = new RunState(request, spec);
  const gate = new InterimGate(state.pathsTotal);
  const workers = Math.min(deps.pool.size, state.jobs.length);

  let interim: Promise<unknown> | undefined;
  const publish = async (status: RunResult["status"]): Promise<RunResult> => {
    const result = await state.result(status, warnings, {
      engineVersion: deps.engineVersion,
      specVersion: spec.specVersion,
      data: request.data,
      seed,
      pathCount: request.pathCount,
      fingerprint,
      createdAt,
      elapsedMs: performance.now() - startedAt,
      workers,
      parameterUncertainty: Boolean(
        spec.lognormal?.meanEstimationMonths || spec.studentT?.meanEstimationMonths,
      ),
    }, deps.metrics);
    onUpdate(result);
    return result;
  };

  const outcome = await deps.pool.execute({
    specJson: JSON.stringify(spec),
    jobs: state.jobs,
    signal,
    onLoaded: (info) => {
      if (info.engineVersion !== deps.engineVersion) {
        throw new Error(`Engine version mismatch: worker has ${info.engineVersion}, expected ${deps.engineVersion}.`);
      }
      state.setEngineInfo(info);
      if (request.models.includes("bootstrap")) warnings.push(...engineWarnings(info));
    },
    onBatch: (batch) => {
      state.add(batch);
      if (gate.passes(state.pathsDone) && !interim) {
        // An interim failure is not fatal: the final result is computed (and reports errors) anyway.
        interim = publish("interim")
          .catch(() => undefined)
          .finally(() => (interim = undefined));
      }
    },
  });
  await interim;
  return publish(outcome === "done" ? "final" : "cancelled");
}

function engineWarnings(info: EngineInfo): string[] {
  if (info.blockLength === null) return [];
  const months = info.blockLength.toFixed(1);
  if (info.blockLengthMethod === "automatic") {
    return [
      `Bootstrap mean block length: ${months} months (automatic: Politis & White 2004 with the Patton, Politis & White 2009 correction).`,
    ];
  }
  if (info.blockLengthMethod === "fallback") {
    return [`Bootstrap mean block length: ${months} months (fixed fallback; automatic selection failed for this data).`];
  }
  return [`Bootstrap mean block length: ${months} months (fixed).`];
}
