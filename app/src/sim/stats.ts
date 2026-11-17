// Statistics with 95% intervals (methodology §5). Intervals cover simulation error only.
//
// Antithetic sampling (ADR-009, methodology §4.1): paths 2j and 2j+1 are a pair. Means use the
// N/2 pair averages. Probabilities and quantiles use an effective sample size from the observed
// within-pair dependence of the event indicator (a design effect): n_eff = (N/2)·p(1−p)/Var(pair avg).
// It is ≥ N/2 always, above N when the pair halves are negatively correlated (monotone metrics),
// and below N when they are positively correlated (e.g. drawdown), so intervals widen there.
import type { Estimate } from "../contracts/types";

export const Z95 = 1.96;
/** Guard for degenerate pair variance 0 (perfectly opposite halves). */
const MAX_EFFECTIVE_FACTOR = 4;

/** Wilson score interval for proportion `p` observed with (effective) sample size `n`. */
export function wilsonInterval(p: number, n: number, method = "wilson95"): Estimate {
  const z2 = Z95 * Z95;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (Z95 / denom) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return { value: p, ciLow: Math.max(0, center - half), ciHigh: Math.min(1, center + half), method };
}

/** Linear-interpolation quantile of ascending `sorted` (NumPy's default). */
export function quantileSorted(sorted: ArrayLike<number>, q: number): number {
  const h = (sorted.length - 1) * q;
  const lo = Math.floor(h);
  const hi = Math.min(lo + 1, sorted.length - 1);
  return sorted[lo]! + (h - lo) * (sorted[hi]! - sorted[lo]!);
}

/**
 * Order-statistic interval for the q-quantile: 1-based ranks N·q ± 1.96·N·√(q(1−q)/n_eff),
 * rounded outward and clamped (n_eff = N for independent paths gives N·q ± 1.96·√(N·q(1−q))).
 * Normal approximation; adequate from one batch (1,000 paths) for q in [0.05, 0.95].
 */
export function orderStatInterval(sorted: ArrayLike<number>, q: number, nEff: number, method = "orderstat95"): Estimate {
  const n = sorted.length;
  let lowRank: number;
  let highRank: number;
  if (n <= EXACT_RANK_MAX) {
    // Small N (interim results, methodology §5.3): exact binomial ranks. Under antithetic pairing
    // no variance reduction is credited (m = min(n, n_eff)), which is conservative.
    const m = Math.max(1, Math.min(n, Math.round(nEff)));
    const [l, u] = exactBinomialRanks(m, q);
    lowRank = Math.max(1, Math.floor((l * n) / m));
    highRank = Math.min(n, Math.ceil((u * n) / m));
  } else {
    const spread = Z95 * n * Math.sqrt((q * (1 - q)) / nEff);
    lowRank = Math.max(1, Math.floor(n * q - spread));
    highRank = Math.min(n, Math.ceil(n * q + spread));
  }
  return { value: quantileSorted(sorted, q), ciLow: sorted[lowRank - 1]!, ciHigh: sorted[highRank - 1]!, method };
}

/** Up to this many paths, quantile intervals use exact binomial ranks instead of the normal approximation. */
export const EXACT_RANK_MAX = 20_000;

/**
 * 1-based ranks [l, u] of the equal-tailed 95% order-statistic interval for the q-quantile:
 * B ~ Binomial(m, q); l = largest rank with P(B ≤ l−1) ≤ 2.5%, u = smallest rank with
 * P(B ≤ u−1) ≥ 97.5%, so P(l ≤ B < u) ≥ 95%. Clamped to 1..m.
 */
export function exactBinomialRanks(m: number, q: number): [number, number] {
  const pmf = new Float64Array(m + 1);
  const mode = Math.min(m, Math.floor((m + 1) * q));
  const ratio = q / (1 - q);
  pmf[mode] = 1; // unnormalised, built outward from the mode to avoid underflow of (1−q)^m
  for (let k = mode; k < m && pmf[k]! > 1e-300; k++) pmf[k + 1] = pmf[k]! * ((m - k) / (k + 1)) * ratio;
  for (let k = mode; k > 0 && pmf[k]! > 1e-300; k--) pmf[k - 1] = (pmf[k]! * (k / (m - k + 1))) / ratio;
  let total = 0;
  for (let k = 0; k <= m; k++) total += pmf[k]!;
  const eps = 1e-12;
  let cdf = 0;
  let l = 1;
  let u = m;
  let foundU = false;
  for (let k = 0; k <= m; k++) {
    cdf += pmf[k]! / total;
    if (cdf <= 0.025 + eps) l = k + 1;
    if (!foundU && cdf >= 0.975 - eps) {
      u = k + 1;
      foundU = true;
    }
  }
  return [Math.max(1, Math.min(l, m)), Math.max(1, Math.min(u, m))];
}

/** Mean ± 1.96·s/√n; over pair averages when `antithetic`. */
export function meanInterval(values: ArrayLike<number>, antithetic: boolean): Estimate {
  const samples = antithetic ? pairAverages(values) : Array.from(values);
  const n = samples.length;
  const mean = samples.reduce((s, x) => s + x, 0) / n;
  const variance = samples.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, n - 1);
  const half = (Z95 * Math.sqrt(variance)) / Math.sqrt(n);
  return { value: mean, ciLow: mean - half, ciHigh: mean + half, method: antithetic ? "mean95-pairs" : "mean95" };
}

function pairAverages(values: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < values.length; i += 2) out.push(0.5 * (values[i]! + values[i + 1]!));
  return out;
}

/** Effective sample size of event `indicator(i)` over `n` antithetic paths (see file header). */
export function pairEffectiveSize(indicator: (i: number) => boolean, n: number): number {
  let count = 0;
  for (let i = 0; i < n; i++) if (indicator(i)) count++;
  const p = count / n;
  if (p === 0 || p === 1) return n;
  let pairVariance = 0;
  for (let i = 0; i + 1 < n; i += 2) {
    const avg = ((indicator(i) ? 1 : 0) + (indicator(i + 1) ? 1 : 0)) / 2;
    pairVariance += (avg - p) ** 2;
  }
  pairVariance /= Math.floor(n / 2);
  if (pairVariance === 0) return MAX_EFFECTIVE_FACTOR * n;
  return Math.min(MAX_EFFECTIVE_FACTOR * n, ((n / 2) * p * (1 - p)) / pairVariance);
}

/**
 * Mean of the worst ⌈α·N⌉ values (CVaR) with an asymptotic interval:
 * Var ≈ [Var(tail) + (1−α)(CVaR − VaR)²] / (α·n_eff).
 */
export function cvarLower(sorted: ArrayLike<number>, alpha: number, nEff: number): Estimate {
  const m = Math.max(1, Math.ceil(alpha * sorted.length));
  let sum = 0;
  for (let i = 0; i < m; i++) sum += sorted[i]!;
  const cvar = sum / m;
  let tailVar = 0;
  for (let i = 0; i < m; i++) tailVar += (sorted[i]! - cvar) ** 2;
  tailVar /= Math.max(1, m - 1);
  const valueAtRisk = sorted[m - 1]!;
  const se = Math.sqrt((tailVar + (1 - alpha) * (cvar - valueAtRisk) ** 2) / (alpha * nEff));
  return { value: cvar, ciLow: cvar - Z95 * se, ciHigh: cvar + Z95 * se, method: "cvar95-asymptotic" };
}

/**
 * Equal-width histogram from the minimum to the 99.5th percentile of ascending `sorted`.
 * Values above the last edge are counted in the last bin (the long right tail would
 * otherwise squeeze every other bin), so the last bin means "≥ its lower edge".
 */
export function histogram(sorted: ArrayLike<number>, bins: number): { binEdges: number[]; counts: number[] } {
  const lo = sorted[0]!;
  let hi = quantileSorted(sorted, 0.995);
  if (!(hi > lo)) hi = lo + Math.max(Math.abs(lo), 1);
  const width = (hi - lo) / bins;
  const binEdges = Array.from({ length: bins + 1 }, (_, i) => lo + i * width);
  const counts = new Array<number>(bins).fill(0);
  for (let i = 0; i < sorted.length; i++) {
    const b = Math.min(bins - 1, Math.max(0, Math.floor((sorted[i]! - lo) / width)));
    counts[b]!++;
  }
  return { binEdges, counts };
}
