// @vitest-environment node
// Security review (docs/SECURITY_REVIEW.md): the worker message handlers must answer malformed
// messages with an error and keep serving later, well-formed messages. Uses a fake engine module
// so it tests the protocol layer only.
import { describe, expect, it } from "vitest";
import { BatchMerger } from "../sim/merger";
import type { FromWorker, ToWorker } from "../workers/protocol";
import { handleStatsRequest } from "../workers/statsCore";
import type { StatsRequest } from "../workers/statsProtocol";
import { createWorkerCore, type EngineModule } from "../workers/workerCore";

function fakeModule(): EngineModule {
  class WasmEngine {
    constructor(specJson: string) {
      if (specJson !== "ok") throw new Error("invalid spec");
    }
    info_json() {
      return JSON.stringify({ engineVersion: "test", batchCount: 1 });
    }
    run_batch(model: string, portfolioIndex: number, batchIndex: number) {
      if (model !== "lognormal" || portfolioIndex !== 0 || batchIndex !== 0) throw new Error("out of range");
      return {
        path_count: () => 2,
        take_terminal_wealth: () => new Float64Array(2),
        take_yearly_wealth: () => new Float32Array(2),
        take_max_drawdown: () => new Float32Array(2),
        take_flags: () => new Uint8Array(2),
        free: () => {},
      };
    }
    free() {}
  }
  return { WasmEngine } as unknown as EngineModule;
}

function harness() {
  const posted: FromWorker[] = [];
  const handle = createWorkerCore(async () => fakeModule(), (msg) => posted.push(msg));
  return { posted, handle };
}

const job = { model: "lognormal" as const, portfolioIndex: 0, batchIndex: 0 };

describe("sim worker protocol", () => {
  it("rejects a batch before any load", async () => {
    const { posted, handle } = harness();
    await handle({ type: "batch", runId: 1, job });
    expect(posted).toEqual([expect.objectContaining({ type: "error", runId: 1 })]);
  });

  it("rejects a batch for a different run id than the loaded one", async () => {
    const { posted, handle } = harness();
    await handle({ type: "load", runId: 1, specJson: "ok" });
    await handle({ type: "batch", runId: 2, job });
    expect(posted.map((m) => m.type)).toEqual(["loaded", "error"]);
  });

  it("reports an invalid spec as an error and recovers for the next load", async () => {
    const { posted, handle } = harness();
    await handle({ type: "load", runId: 1, specJson: "hostile" });
    await handle({ type: "load", runId: 2, specJson: "ok" });
    expect(posted.map((m) => m.type)).toEqual(["error", "loaded"]);
  });

  it("rejects out-of-range job indices and a missing job", async () => {
    const { posted, handle } = harness();
    await handle({ type: "load", runId: 1, specJson: "ok" });
    await handle({ type: "batch", runId: 1, job: { ...job, portfolioIndex: 99 } });
    await handle({ type: "batch", runId: 1, job: undefined } as unknown as ToWorker);
    expect(posted.map((m) => m.type)).toEqual(["loaded", "error", "error"]);
  });

  it("SEC-07 (fixed): a null message is answered with an error and does not wedge the queue", async () => {
    const { posted, handle } = harness();
    await handle(null as unknown as ToWorker);
    await handle({ type: "load", runId: 2, specJson: "ok" });
    expect(posted.map((m) => m.type)).toEqual(["error", "loaded"]);
    expect(posted[0]).toMatchObject({ runId: -1 });
  });

  it("SEC-07 (fixed): an unknown message type is rejected, not treated as a batch", async () => {
    const { posted, handle } = harness();
    await handle({ type: "load", runId: 1, specJson: "ok" });
    await handle({ type: "evil", runId: 1, job } as unknown as ToWorker);
    expect(posted.map((m) => m.type)).toEqual(["loaded", "error"]);
  });
});

describe("sim worker protocol: malformed batch jobs (SEC-07)", () => {
  it.each([
    ["fractional batch index", { ...job, batchIndex: 0.5 }],
    ["negative portfolio index", { ...job, portfolioIndex: -1 }],
    ["non-string model", { ...job, model: 7 }],
    ["job is a string", "lognormal"],
  ])("rejects a %s with an error", async (_name, badJob) => {
    const { posted, handle } = harness();
    await handle({ type: "load", runId: 1, specJson: "ok" });
    await handle({ type: "batch", runId: 1, job: badJob } as unknown as ToWorker);
    expect(posted.map((m) => m.type)).toEqual(["loaded", "error"]);
  });

  it("rejects a load whose specJson is not a string", async () => {
    const { posted, handle } = harness();
    await handle({ type: "load", runId: 1, specJson: { evil: true } } as unknown as ToWorker);
    expect(posted).toEqual([expect.objectContaining({ type: "error", runId: 1 })]);
  });
});

describe("stats worker protocol", () => {
  it("answers a malformed request with an error response", () => {
    const r = handleStatsRequest({ id: 7, series: null, ctx: null } as unknown as StatsRequest);
    expect(r).toMatchObject({ type: "error", id: 7 });
  });

  it("SEC-07 (fixed): a null request returns an error instead of throwing", () => {
    expect(handleStatsRequest(null as unknown as StatsRequest)).toMatchObject({ type: "error", id: -1 });
  });
});

describe("main thread rejects malformed worker results (BatchMerger)", () => {
  const payload = (n: number, years = 2) => ({
    paths: n,
    terminal: new Float64Array(n),
    yearly: new Float32Array(n * years),
    maxDrawdown: new Float32Array(n),
    flags: new Uint8Array(n),
  });

  it("rejects wrong sizes, out-of-range and duplicate batches", () => {
    const m = new BatchMerger(4, 2, 2);
    expect(() => m.add(0, payload(3))).toThrow();
    expect(() => m.add(0, { ...payload(2), yearly: new Float32Array(1) })).toThrow();
    expect(() => m.add(5, payload(2))).toThrow();
    expect(() => m.add(-1, payload(2))).toThrow();
    m.add(0, payload(2));
    expect(() => m.add(0, payload(2))).toThrow();
  });

  it("SEC-09 (fixed): rejects a fractional batch index and short maxDrawdown/flags arrays", () => {
    const m = new BatchMerger(4, 2, 2);
    expect(() => m.add(0.5, payload(2))).toThrow();
    expect(() => m.add(1, { ...payload(2), flags: new Uint8Array(0) })).toThrow();
    expect(() => m.add(1, { ...payload(2), maxDrawdown: new Float32Array(1) })).toThrow();
    m.add(1, payload(2)); // a correct batch is still accepted afterwards
    expect(m.mergedPaths).toBe(0); // batch 0 has not arrived, so nothing is exposed yet
  });
});
