// Small numeric helpers used by the UI (input checks) and the mock engine.

/** Cholesky factor of a symmetric matrix. Returns null if it is not positive definite. */
export function cholesky(m: number[][]): number[][] | null {
  const n = m.length;
  const L: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = m[i]![j]!;
      for (let k = 0; k < j; k++) sum -= L[i]![k]! * L[j]![k]!;
      if (i === j) {
        if (sum <= 1e-12) return null;
        L[i]![i] = Math.sqrt(sum);
      } else {
        L[i]![j] = sum / L[j]![j]!;
      }
    }
  }
  return L;
}

/** Wilson score interval (docs/methodology.md §5.1), z = 1.96. */
export function wilson(k: number, n: number, z = 1.96): { value: number; ciLow: number; ciHigh: number } {
  if (n <= 0) return { value: 0, ciLow: 0, ciHigh: 1 };
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z / denom) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return { value: p, ciLow: Math.max(0, center - half), ciHigh: Math.min(1, center + half) };
}

/** Sample quantile of a sorted array (linear interpolation). */
export function quantileSorted(sorted: ArrayLike<number>, q: number): number {
  const n = sorted.length;
  if (n === 0) return NaN;
  const pos = (n - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo]!;
  const b = sorted[hi]!;
  return a + (b - a) * (pos - lo);
}

/** Bins raw values into equal-width bins between lo and hi (values outside are clamped into the end bins). */
export function binValues(values: ArrayLike<number>, bins: number, lo?: number, hi?: number): { binEdges: number[]; counts: number[] } {
  let min = lo ?? Infinity;
  let max = hi ?? -Infinity;
  if (lo === undefined || hi === undefined) {
    for (let i = 0; i < values.length; i++) {
      const v = values[i]!;
      if (lo === undefined && v < min) min = v;
      if (hi === undefined && v > max) max = v;
    }
  }
  if (!(max > min)) max = min + 1;
  const width = (max - min) / bins;
  const counts = new Array<number>(bins).fill(0);
  for (let i = 0; i < values.length; i++) {
    let b = Math.floor((values[i]! - min) / width);
    if (b < 0) b = 0;
    else if (b >= bins) b = bins - 1;
    counts[b]!++;
  }
  const binEdges = Array.from({ length: bins + 1 }, (_, i) => min + i * width);
  return { binEdges, counts };
}

/** Arithmetic annual (a, s) → monthly log parameters (methodology §3.1, DEVELOPMENT_PLAN §4). */
export function arithmeticToMonthlyLog(a: number, s: number): { m: number; sigma: number } {
  const varA = Math.log(1 + (s * s) / ((1 + a) * (1 + a)));
  const mA = Math.log(1 + a) - varA / 2;
  return { m: mA / 12, sigma: Math.sqrt(varA / 12) };
}
