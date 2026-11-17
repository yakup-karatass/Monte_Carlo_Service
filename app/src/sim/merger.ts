// Ordered merge of one (model, portfolio)'s batches (ADR-004, architectural_design §6.4).
// Each batch is copied straight into its fixed slot (batch i holds paths i·B … i·B+B−1);
// only the contiguous prefix of arrived batches is exposed, so every statistic is computed
// from the same paths in the same order whatever order the workers finish in.
import type { PathSeries } from "./metrics";

export interface BatchPayload {
  paths: number;
  terminal: Float64Array;
  yearly: Float32Array;
  maxDrawdown: Float32Array;
  flags: Uint8Array;
}

export class BatchMerger {
  private readonly terminal: Float64Array;
  private readonly yearly: Float32Array;
  private readonly maxDrawdown: Float32Array;
  private readonly flags: Uint8Array;
  private readonly arrived: boolean[];
  private nextBatch = 0;
  private merged = 0;

  constructor(
    private readonly pathCount: number,
    private readonly years: number,
    private readonly batchSize: number,
  ) {
    this.terminal = new Float64Array(pathCount);
    this.yearly = new Float32Array(pathCount * years);
    this.maxDrawdown = new Float32Array(pathCount);
    this.flags = new Uint8Array(pathCount);
    this.arrived = new Array<boolean>(Math.ceil(pathCount / batchSize)).fill(false);
  }

  get mergedPaths(): number {
    return this.merged;
  }

  get complete(): boolean {
    return this.merged === this.pathCount;
  }

  add(batchIndex: number, b: BatchPayload): void {
    if (!Number.isInteger(batchIndex) || batchIndex < 0 || batchIndex >= this.arrived.length) {
      throw new Error(`batch ${batchIndex} out of range`);
    }
    if (this.arrived[batchIndex]) throw new Error(`batch ${batchIndex} arrived twice`);
    const offset = batchIndex * this.batchSize;
    const expected = Math.min(this.batchSize, this.pathCount - offset);
    if (
      b.paths !== expected ||
      b.terminal.length !== expected ||
      b.yearly.length !== expected * this.years ||
      b.maxDrawdown.length !== expected ||
      b.flags.length !== expected
    ) {
      throw new Error(`batch ${batchIndex} has size ${b.paths}, expected ${expected}`);
    }
    this.terminal.set(b.terminal, offset);
    this.yearly.set(b.yearly, offset * this.years);
    this.maxDrawdown.set(b.maxDrawdown, offset);
    this.flags.set(b.flags, offset);
    this.arrived[batchIndex] = true;
    while (this.nextBatch < this.arrived.length && this.arrived[this.nextBatch]) {
      this.merged = Math.min(this.pathCount, (this.nextBatch + 1) * this.batchSize);
      this.nextBatch++;
    }
  }

  /** Views of the merged prefix (no copy). */
  series(): PathSeries {
    const n = this.merged;
    return {
      paths: n,
      years: this.years,
      terminal: this.terminal.subarray(0, n),
      yearly: this.yearly.subarray(0, n * this.years),
      maxDrawdown: this.maxDrawdown.subarray(0, n),
      flags: this.flags.subarray(0, n),
    };
  }
}
