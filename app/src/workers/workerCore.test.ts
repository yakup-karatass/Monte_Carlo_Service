// @vitest-environment node
// Runs the worker message handler against the real wasm engine (built by wasm-pack into
// src/engine-pkg) and checks its output against the native golden vectors (V13).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import * as pkg from "../engine-pkg/engine.js";
import enginePackage from "../engine-pkg/package.json";
import type { ModelId } from "../contracts/types";
import type { BatchResultMessage, FromWorker } from "./protocol";
import { createWorkerCore, type EngineModule } from "./workerCore";

const fromRoot = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const goldenSpec = readFileSync(fromRoot("engine/tests/data/golden_spec.json"), "utf8");
const golden = JSON.parse(readFileSync(fromRoot("engine/tests/data/golden_values.json"), "utf8")) as {
  engineVersion: string;
  cases: Array<{ model: ModelId; portfolio: number; batch: number; firstTerminalBits: string[] }>;
};

beforeAll(() => {
  pkg.initSync({ module: readFileSync(fileURLToPath(new URL("../engine-pkg/engine_bg.wasm", import.meta.url))) });
});

function harness() {
  const posted: Array<{ msg: FromWorker; transfer: Transferable[] }> = [];
  const handle = createWorkerCore(async () => pkg as unknown as EngineModule, (msg, transfer) => posted.push({ msg, transfer }));
  return { posted, handle };
}

describe("worker core", () => {
  it("loads a spec and reports engine info", async () => {
    const { posted, handle } = harness();
    await handle({ type: "load", runId: 1, specJson: goldenSpec });
    const msg = posted[0]!.msg;
    if (msg.type !== "loaded") throw new Error(JSON.stringify(msg));
    expect(msg.info.engineVersion).toBe(enginePackage.version);
    expect(msg.info.engineVersion).toBe(golden.engineVersion);
    expect(msg.info.batchCount).toBe(8);
    expect(msg.info.blockLengthMethod).toBe("automatic");
    expect(msg.info).toMatchObject({ replayWindows: 121, historyMonths: 240, degreesOfFreedom: 5 });
  });

  it("runs batches bit-identical to the native engine and transfers the buffers", async () => {
    const { posted, handle } = harness();
    await handle({ type: "load", runId: 2, specJson: goldenSpec });
    for (const c of golden.cases) {
      await handle({ type: "batch", runId: 2, job: { model: c.model, portfolioIndex: c.portfolio, batchIndex: c.batch } });
      const { msg, transfer } = posted.at(-1)!;
      const result = msg as BatchResultMessage;
      const paths = c.model === "replay" ? 121 : 1000; // replay: one path per 10-year window of 240 months
      expect(result.paths).toBe(paths);
      expect(result.yearly).toHaveLength(paths * 10);
      const bits = new BigUint64Array(result.terminal.buffer, 0, 3);
      expect(Array.from(bits, String)).toEqual(c.firstTerminalBits);
      expect(transfer).toContain(result.terminal.buffer);
      expect(transfer).toHaveLength(4);
    }
  });

  it("reports an invalid spec as an error message", async () => {
    const { posted, handle } = harness();
    await handle({ type: "load", runId: 3, specJson: '{"specVersion":"1"}' });
    expect(posted[0]!.msg).toMatchObject({ type: "error", runId: 3 });
  });

  it("reports a batch before any load as an error", async () => {
    const { posted, handle } = harness();
    await handle({ type: "batch", runId: 4, job: { model: "lognormal", portfolioIndex: 0, batchIndex: 0 } });
    expect(posted[0]!.msg).toMatchObject({ type: "error", runId: 4 });
  });
});
