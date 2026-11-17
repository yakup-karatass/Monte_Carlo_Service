// The worker's message handler, independent of the Worker global so it can be tested in Node.
// One engine instance per run; one wasm call per batch (ADR-005); results are posted with their
// ArrayBuffers in the transfer list (ADR-003), so they move instead of being copied.
import type { EngineInfo } from "../sim/engineSpec";
import type { FromWorker, ToWorker } from "./protocol";

/** The part of the wasm-bindgen module (src/engine-pkg/engine.js) the worker uses. */
export interface EngineModule {
  WasmEngine: new (specJson: string) => {
    info_json(): string;
    run_batch(model: string, portfolioIndex: number, batchIndex: number): {
      path_count(): number;
      take_terminal_wealth(): Float64Array;
      take_yearly_wealth(): Float32Array;
      take_max_drawdown(): Float32Array;
      take_flags(): Uint8Array;
      free(): void;
    };
    free(): void;
  };
}

type Post = (msg: FromWorker, transfer: Transferable[]) => void;

export function createWorkerCore(loadModule: () => Promise<EngineModule>, post: Post): (msg: unknown) => Promise<void> {
  let modulePromise: Promise<EngineModule> | undefined;
  let engine: InstanceType<EngineModule["WasmEngine"]> | undefined;
  let engineRunId = -1;

  const handle = async (raw: unknown): Promise<void> => {
    const runId = runIdOf(raw);
    try {
      const msg = checkMessage(raw); // SEC-07: unknown shapes are errors, never treated as a batch
      if (msg.type === "load") {
        const mod = await (modulePromise ??= loadModule());
        engine?.free();
        engine = undefined;
        engine = new mod.WasmEngine(msg.specJson);
        engineRunId = msg.runId;
        post({ type: "loaded", runId: msg.runId, info: JSON.parse(engine.info_json()) as EngineInfo }, []);
        return;
      }
      if (!engine || engineRunId !== msg.runId) throw new Error(`no engine loaded for run ${msg.runId}`);
      const { model, portfolioIndex, batchIndex } = msg.job;
      const batch = engine.run_batch(model, portfolioIndex, batchIndex);
      const result = {
        type: "batch" as const,
        runId: msg.runId,
        job: msg.job,
        paths: batch.path_count(),
        terminal: batch.take_terminal_wealth(),
        yearly: batch.take_yearly_wealth(),
        maxDrawdown: batch.take_max_drawdown(),
        flags: batch.take_flags(),
      };
      batch.free();
      post(result, [result.terminal.buffer, result.yearly.buffer, result.maxDrawdown.buffer, result.flags.buffer]);
    } catch (e) {
      post({ type: "error", runId, message: errorMessage(e) }, []);
    }
  };

  // Handle messages strictly one after another (a load may await the module). A failure inside
  // `handle` (even in `post`) must not wedge the queue for later messages (SEC-07).
  let queue = Promise.resolve();
  return (msg) => (queue = queue.then(() => handle(msg)).catch(() => {}));
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isIndex = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0;

function runIdOf(raw: unknown): number {
  return isObject(raw) && typeof raw.runId === "number" && Number.isFinite(raw.runId) ? raw.runId : -1;
}

function checkMessage(raw: unknown): ToWorker {
  if (!isObject(raw) || typeof raw.runId !== "number" || !Number.isFinite(raw.runId)) {
    throw new Error("malformed message: expected an object with a numeric runId");
  }
  if (raw.type === "load") {
    if (typeof raw.specJson !== "string") throw new Error("malformed load message: specJson must be a string");
    return raw as unknown as ToWorker;
  }
  if (raw.type === "batch") {
    const job = raw.job;
    if (!isObject(job) || typeof job.model !== "string" || !isIndex(job.portfolioIndex) || !isIndex(job.batchIndex)) {
      throw new Error("malformed batch message: job needs a model and non-negative integer indices");
    }
    return raw as unknown as ToWorker;
  }
  throw new Error(`unknown message type ${JSON.stringify(String(raw.type)).slice(0, 40)}`);
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
