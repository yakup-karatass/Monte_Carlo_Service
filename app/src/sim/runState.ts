// The state of one run: a merger per (model, portfolio) and the RunResult built from them.
// Replay has one path per historical window (pathsFor), and is left out when there are none.
import type { ModelId, RunRequest, RunResult } from "../contracts/types";
import type { BatchJob, BatchResultMessage } from "../workers/protocol";
import { pathsFor, replayWindows, type EngineInfo, type EngineSpec } from "./engineSpec";
import { BatchMerger } from "./merger";
import type { MetricsRunner } from "./metricsRunner";
import { assembleRunResult } from "./result";

interface Combo {
  model: ModelId;
  portfolioIndex: number;
  paths: number;
  merger: BatchMerger;
}

export class RunState {
  /** Model-major, so the first model's batches run first (ADR-008: primary model first). */
  readonly jobs: BatchJob[];
  private readonly combos: Combo[];
  private info: EngineInfo | undefined;

  constructor(
    private readonly request: RunRequest,
    private readonly spec: EngineSpec,
  ) {
    this.combos = request.models
      .filter((model) => pathsFor(spec, model) > 0)
      .flatMap((model) =>
        spec.portfolios.map((_, portfolioIndex) => {
          const paths = pathsFor(spec, model);
          return { model, portfolioIndex, paths, merger: new BatchMerger(paths, spec.horizonYears, spec.batchSize) };
        }),
      );
    this.jobs = this.combos.flatMap(({ model, portfolioIndex, paths }) =>
      Array.from({ length: Math.ceil(paths / spec.batchSize) }, (_, batchIndex) => ({ model, portfolioIndex, batchIndex })),
    );
  }

  get pathsTotal(): number {
    return this.combos.reduce((s, c) => s + c.paths, 0);
  }

  get pathsDone(): number {
    return this.combos.reduce((s, c) => s + c.merger.mergedPaths, 0);
  }

  setEngineInfo(info: EngineInfo): void {
    this.info = info;
  }

  engineInfo(): EngineInfo | undefined {
    return this.info;
  }

  add(result: BatchResultMessage): void {
    const combo = this.combos.find((c) => c.model === result.job.model && c.portfolioIndex === result.job.portfolioIndex);
    if (!combo) throw new Error(`unexpected batch for ${result.job.model} / portfolio ${result.job.portfolioIndex}`);
    combo.merger.add(result.job.batchIndex, result);
  }

  /**
   * Builds the RunResult with `metrics`. A final result hands the merged arrays over to the
   * runner (they may be transferred to a worker); the state must not be used afterwards.
   */
  async result(
    status: RunResult["status"],
    warnings: string[],
    provenance: RunResult["provenance"],
    metrics: MetricsRunner,
  ): Promise<RunResult> {
    const totalContributed = this.info?.totalContributed ?? Number.NaN;
    const pathsDone = this.pathsDone;
    const ready = this.combos.filter((c) => c.merger.mergedPaths > 0);
    const sets = await metrics.compute(
      ready.map((c) => ({
        series: c.merger.series(),
        ctx: {
          goalAmount: this.request.goalAmount,
          totalContributed,
          antithetic: this.antithetic(c.model),
          final: status === "final",
          stressTest: c.model === "replay",
        },
      })),
      { detach: status === "final" },
    );
    return assembleRunResult({
      status,
      pathsDone,
      pathsTotal: this.pathsTotal,
      portfolioIds: this.spec.portfolios.map((p) => p.id),
      metrics: ready.map((c, i) => ({ portfolioId: this.spec.portfolios[c.portfolioIndex]!.id, model: c.model, metrics: sets[i]! })),
      hasGoal: this.request.goalAmount !== undefined,
      totalContributed,
      bootstrapBlockLength:
        this.request.models.includes("bootstrap") && this.info?.blockLength != null && this.info.blockLengthMethod
          ? { months: this.info.blockLength, method: this.info.blockLengthMethod }
          : undefined,
      studentTDegreesOfFreedom: this.request.models.includes("studentT")
        ? (this.info?.degreesOfFreedom ?? this.spec.studentT?.degreesOfFreedom ?? undefined)
        : undefined,
      replayWindows: this.request.models.includes("replay") ? replayWindows(this.spec) : undefined,
      warnings,
      provenance,
    });
  }

  private antithetic(model: ModelId): boolean {
    if (model === "lognormal") return this.spec.lognormal?.antithetic ?? false;
    if (model === "studentT") return this.spec.studentT?.antithetic ?? false;
    return false;
  }
}
