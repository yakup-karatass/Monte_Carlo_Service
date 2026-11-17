// When to publish interim results (ADR-007): after the first 10,000 paths, then at each
// further 10% of the run. Completion is never an interim point; the final result covers it.

const FIRST_INTERIM_PATHS = 10_000;

export class InterimGate {
  private next: number;
  private readonly step: number;

  constructor(private readonly total: number) {
    this.step = total / 10;
    this.next = Math.min(FIRST_INTERIM_PATHS, total);
  }

  /** True when `done` paths (merged, across all models and portfolios) reach the next point. */
  passes(done: number): boolean {
    if (done < this.next || done >= this.total) return false;
    this.next = (Math.floor(done / this.step) + 1) * this.step;
    return true;
  }
}
