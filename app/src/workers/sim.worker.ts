// Module worker (ADR-003): loads its own wasm engine instance and runs whole batches.
// The wasm file is located by the wasm-pack glue via new URL("engine_bg.wasm", import.meta.url),
// which Vite emits as an asset.
import init, * as enginePkg from "../engine-pkg/engine.js";
import type { ToWorker } from "./protocol";
import { createWorkerCore, type EngineModule } from "./workerCore";

const scope = self as unknown as DedicatedWorkerGlobalScope;

const handle = createWorkerCore(
  async () => {
    await init();
    return enginePkg as unknown as EngineModule;
  },
  (msg, transfer) => scope.postMessage(msg, transfer),
);

scope.onmessage = (event: MessageEvent<ToWorker>) => {
  void handle(event.data);
};
