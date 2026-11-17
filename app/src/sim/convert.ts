// Parameter conversion (DEVELOPMENT_PLAN §4, methodology §3.1 notation warning, ADR-016).
// The engine takes monthly LOG parameters: logMean = m (mean of ln(1+r)), logVol = σ.
// The Rust copy (engine/src/convert.rs) is pinned to the same golden vector (V12).

/** Monthly log volatility below this is rounding noise (real series are ≥ 1e-4). */
const VOL_NOISE_FLOOR = 1e-12;

export interface LogParams {
  logMean: number[];
  logVol: number[];
  /** Correlation of monthly log returns. */
  correlation: number[][];
}

/**
 * Arithmetic annual expected return `a` and annual volatility `s` → monthly log parameters:
 * σ_A² = ln(1 + s²/(1+a)²), m_A = ln(1+a) − σ_A²/2, m = m_A/12, σ_m² = σ_A²/12.
 */
export function arithmeticToMonthlyLog(a: number, s: number): { logMean: number; logVol: number } {
  const varAnnual = Math.log1p((s * s) / ((1 + a) * (1 + a)));
  const meanAnnual = Math.log1p(a) - varAnnual / 2;
  return { logMean: meanAnnual / 12, logVol: Math.sqrt(varAnnual / 12) };
}

/** Annual rate → the monthly rate with the same compound growth: (1+i)^(1/12) − 1. */
export function annualToMonthlyRate(annual: number): number {
  return Math.expm1(Math.log1p(annual) / 12);
}

/** The constant per-period rate with the same compound growth as `rates`. */
export function geometricMeanRate(rates: number[]): number {
  const meanLog = rates.reduce((s, r) => s + Math.log1p(r), 0) / rates.length;
  return Math.expm1(meanLog);
}

/**
 * Monthly log-return means, sample standard deviations (n − 1) and correlations,
 * estimated from simple returns `returns[month][asset]` (methodology §7).
 * A constant series gets volatility 0 and correlation 0 with the others.
 */
export function estimateLogParams(returns: number[][]): LogParams {
  const n = returns.length;
  const k = returns[0]?.length ?? 0;
  const logs = returns.map((row) => row.map((r) => Math.log1p(r)));
  const logMean = Array.from({ length: k }, (_, j) => logs.reduce((s, row) => s + row[j]!, 0) / n);
  const cov = (i: number, j: number) =>
    logs.reduce((s, row) => s + (row[i]! - logMean[i]!) * (row[j]! - logMean[j]!), 0) / (n - 1);
  // Below VOL_NOISE_FLOOR only rounding noise of a constant series is left: treat it as 0.
  const logVol = logMean.map((_, j) => {
    const sd = Math.sqrt(cov(j, j));
    return sd < VOL_NOISE_FLOOR ? 0 : sd;
  });
  const correlation = logMean.map((_, i) =>
    logMean.map((__, j) => {
      if (i === j) return 1;
      const denom = logVol[i]! * logVol[j]!;
      return denom > 0 ? Math.max(-1, Math.min(1, cov(i, j) / denom)) : 0;
    }),
  );
  return { logMean, logVol, correlation };
}
