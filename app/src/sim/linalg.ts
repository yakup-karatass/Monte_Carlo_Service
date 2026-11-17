// Positive semi-definiteness check for correlation matrices (same tolerance as engine/src/linalg.rs).
const TOLERANCE = 1e-10;

/** True if a Cholesky factorisation (allowing zero pivots) succeeds. */
export function isPositiveSemiDefinite(a: number[][]): boolean {
  const k = a.length;
  const l = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  for (let j = 0; j < k; j++) {
    let pivot = a[j]![j]!;
    for (let p = 0; p < j; p++) pivot -= l[j]![p]! ** 2;
    if (pivot < -TOLERANCE) return false;
    const diag = Math.sqrt(Math.max(0, pivot));
    l[j]![j] = diag;
    for (let i = j + 1; i < k; i++) {
      let residual = a[i]![j]!;
      for (let p = 0; p < j; p++) residual -= l[i]![p]! * l[j]![p]!;
      if (diag > TOLERANCE) l[i]![j] = residual / diag;
      else if (Math.abs(residual) > 1e-8) return false;
    }
  }
  return true;
}
