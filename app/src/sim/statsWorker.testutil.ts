// A stats worker behind a real structured-clone boundary (with transfer), like postMessage (not shipped).
import type { StatsRequest, StatsResponse } from "../workers/statsProtocol";
import { handleStatsRequest } from "../workers/statsCore";
import type { StatsWorkerLike } from "./statsPool";

export class CloningStatsWorker implements StatsWorkerLike {
  received = 0;
  private onMessage: (m: StatsResponse) => void = () => {};

  constructor(private readonly failWith?: string) {}

  listen(onMessage: (m: StatsResponse) => void): void {
    this.onMessage = onMessage;
  }

  send(msg: StatsRequest, transfer: Transferable[]): void {
    this.received++;
    const copy = structuredClone(msg, { transfer });
    setTimeout(() => {
      const reply = this.failWith ? { type: "error" as const, id: copy.id, message: this.failWith } : handleStatsRequest(copy);
      this.onMessage(structuredClone(reply));
    }, 0);
  }

  terminate(): void {}
}
