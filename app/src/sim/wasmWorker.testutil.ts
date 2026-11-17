// An in-process WorkerLike backed by the real wasm engine, for Node tests (not shipped).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as pkg from "../engine-pkg/engine.js";
import type { FromWorker, ToWorker } from "../workers/protocol";
import { createWorkerCore, type EngineModule } from "../workers/workerCore";
import type { WorkerLike } from "./workerPool";

let initialised = false;

export function initWasmForTests(): void {
  if (initialised) return;
  pkg.initSync({ module: readFileSync(fileURLToPath(new URL("../engine-pkg/engine_bg.wasm", import.meta.url))) });
  initialised = true;
}

export class WasmTestWorker implements WorkerLike {
  private onMessage: (m: FromWorker) => void = () => {};
  private readonly core = createWorkerCore(
    async () => pkg as unknown as EngineModule,
    (msg) => setTimeout(() => this.onMessage(msg), 0),
  );

  listen(onMessage: (m: FromWorker) => void): void {
    this.onMessage = onMessage;
  }

  send(msg: ToWorker): void {
    setTimeout(() => void this.core(msg), 0);
  }

  terminate(): void {}
}
