// MOCK SimulationApi for UI development. NOT the real engine (app/src/sim/, backend agent).
// It runs a small, honest-but-simplified Monte Carlo in the main thread (one blended asset per
// portfolio, a sample of paths) and reports progress as if it were running request.pathCount
// paths, so the UI can show interim results and a narrowing interval. Every result it returns
// carries a warning saying so.

import type {
  DataSource,
  Estimate,
  LeverResult,
  MetricSet,
  ModelId,
  PortfolioSpec,
  QuantileKey,
  RunRequest,
  RunResult,
  SimulationApi,
} from "../../contracts/types";
import { arithmeticToMonthlyLog, binValues, cholesky, quantileSorted, wilson } from "../lib/stats";
import { mulberry32, normalSource } from "../lib/rng";
import { LEVER_PATHS, leverMetricOf, leverSkipReason, leverValue, withLever } from "../lib/levers";

export const MOCK_ENGINE_VERSION = "mock-0.0.0";
const ROUNDS = 10;
const STEP_BUDGET = 24_000_000; // simulated asset-months across the whole run

interface MockOptions {
  /** Pause between interim results, ms. */
  roundDelayMs?: number;
}

interface Accumulator {
  terminal: number[];
  yearly: number[][]; // per year index, values
  drawdown: number[];
  goalHits: number;
  ruined: number;
  examples: number[][];
}

/** Per-asset parameters the mock assumes for snapshot/upload data (it does not read the data). */
function mockAssetParams(id: string): { a: number; s: number } {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  const a = 0.02 + (h % 60) / 1000; // 2%..8%
  const s = 0.02 + ((h >>> 8) % 160) / 1000; // 2%..18%
  return { a, s };
}

function portfolioParams(
  portfolio: PortfolioSpec,
  data: DataSource,
  request: RunRequest,
): { m: number; sigma: number } {
  const ids = Object.keys(portfolio.weights);
  let mean = 0;
  let variance = 0;
  if (data.kind === "assumptions") {
    const idx = new Map(data.assets.map((a, i) => [a.id, i]));
    for (const i of ids) {
      const ai = data.assets[idx.get(i) ?? -1];
      if (!ai) continue;
      const wi = portfolio.weights[i] ?? 0;
      mean += wi * ai.expectedAnnualReturn;
      for (const j of ids) {
        const aj = data.assets[idx.get(j) ?? -1];
        if (!aj) continue;
        const wj = portfolio.weights[j] ?? 0;
        const rho = data.correlation[idx.get(i)!]?.[idx.get(j)!] ?? (i === j ? 1 : 0);
        variance += wi * wj * rho * ai.annualVolatility * aj.annualVolatility;
      }
    }
  } else {
    for (const i of ids) {
      const p = mockAssetParams(i);
      const wi = portfolio.weights[i] ?? 0;
      mean += wi * p.a;
      variance += wi * wi * p.s * p.s;
    }
  }
  if (request.inflationAdjusted) {
    const infl = request.inflationAnnual ?? 0.02;
    mean = (1 + mean) / (1 + infl) - 1;
  }
  const { m, sigma } = arithmeticToMonthlyLog(mean, Math.sqrt(Math.max(variance, 0)));
  return { m: m + Math.log(1 - request.annualFee / 12), sigma };
}

function seedNumber(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

function simulateChunk(
  acc: Accumulator,
  count: number,
  params: { m: number; sigma: number },
  model: ModelId,
  request: RunRequest,
  rand: () => number,
): void {
  const normal = normalSource(rand);
  const months = request.horizonYears * 12;
  const growth = request.contributionGrowth ?? 0;
  const goal = request.goalAmount;
  // "studentT", "bootstrap" and "replay" in the mock: Student-t(5) shocks scaled to the same variance, i.e. fatter tails.
  const nu = 5;
  const tScale = Math.sqrt((nu - 2) / nu);
  for (let p = 0; p < count; p++) {
    let w = request.initialAmount;
    let peak = w;
    let maxDd = 0;
    let ruined = false;
    const yearly: number[] = [];
    for (let t = 1; t <= months; t++) {
      let z = normal();
      if (model !== "lognormal") {
        let chi = 0;
        for (let k = 0; k < nu; k++) {
          const g = normal();
          chi += g * g;
        }
        z = (z / Math.sqrt(chi / nu)) * tScale;
      }
      if (!ruined) {
        w *= Math.exp(params.m + params.sigma * z);
        const year = Math.floor((t - 1) / 12);
        w += request.monthlyContribution * Math.pow(1 + growth, year);
        if (w <= 0) {
          w = 0;
          ruined = true;
        }
      }
      if (w > peak) peak = w;
      if (peak > 0) maxDd = Math.max(maxDd, (peak - w) / peak);
      if (t % 12 === 0) yearly.push(w);
    }
    acc.terminal.push(w);
    yearly.forEach((v, i) => acc.yearly[i]!.push(v));
    acc.drawdown.push(maxDd);
    if (goal !== undefined && w >= goal) acc.goalHits++;
    if (ruined) acc.ruined++;
    if (acc.examples.length < 200) acc.examples.push(yearly);
  }
}

/** Estimate for a quantile with an order-statistic style interval at the displayed sample size. */
function quantileEstimate(sorted: number[], q: number, nDisplay: number): Estimate {
  const half = 1.96 * Math.sqrt((q * (1 - q)) / Math.max(nDisplay, 1));
  return {
    value: quantileSorted(sorted, q),
    ciLow: quantileSorted(sorted, Math.max(0, q - half)),
    ciHigh: quantileSorted(sorted, Math.min(1, q + half)),
    method: "orderstat95",
  };
}

function proportion(k: number, n: number, nDisplay: number): Estimate {
  const share = n > 0 ? k / n : 0;
  const w = wilson(Math.round(share * nDisplay), nDisplay);
  return { value: share, ciLow: w.ciLow, ciHigh: w.ciHigh, method: "wilson95" };
}

function buildMetrics(acc: Accumulator, request: RunRequest, totalContributed: number, nDisplay: number): MetricSet {
  const n = acc.terminal.length;
  const sorted = [...acc.terminal].sort((a, b) => a - b);
  const mean = sorted.reduce((s, v) => s + v, 0) / Math.max(n, 1);
  const sd = Math.sqrt(sorted.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(n - 1, 1));
  const se = sd / Math.sqrt(Math.max(nDisplay, 1));
  const qs: Record<QuantileKey, number> = { p5: 0.05, p25: 0.25, p50: 0.5, p75: 0.75, p95: 0.95 };
  const terminalQuantiles = Object.fromEntries(
    Object.entries(qs).map(([k, q]) => [k, quantileEstimate(sorted, q, nDisplay)]),
  ) as Record<QuantileKey, Estimate>;
  const tailN = Math.max(1, Math.floor(n * 0.05));
  const tail = sorted.slice(0, tailN);
  const cvar = tail.reduce((s, v) => s + v, 0) / tailN;
  const tailSd = Math.sqrt(tail.reduce((s, v) => s + (v - cvar) ** 2, 0) / Math.max(tailN - 1, 1));
  const tailSe = tailSd / Math.sqrt(Math.max(nDisplay * 0.05, 1));
  const lossK = sorted.filter((v) => v < totalContributed).length;
  const dd = [...acc.drawdown].sort((a, b) => a - b);
  const yearlyBands = acc.yearly.map((vals, i) => {
    const s = [...vals].sort((a, b) => a - b);
    return {
      year: i + 1,
      p5: quantileSorted(s, 0.05),
      p25: quantileSorted(s, 0.25),
      p50: quantileSorted(s, 0.5),
      p75: quantileSorted(s, 0.75),
      p95: quantileSorted(s, 0.95),
    };
  });
  const histHi = quantileSorted(sorted, 0.995);
  const hist = binValues(sorted, 48, Math.min(0, sorted[0] ?? 0), histHi);
  const scale = nDisplay / Math.max(n, 1);
  return {
    goalProbability: request.goalAmount !== undefined ? proportion(acc.goalHits, n, nDisplay) : undefined,
    lossProbability: proportion(lossK, n, nDisplay),
    terminalMean: { value: mean, ciLow: mean - 1.96 * se, ciHigh: mean + 1.96 * se, method: "mean95" },
    terminalQuantiles,
    cvar5: { value: cvar, ciLow: cvar - 1.96 * tailSe, ciHigh: cvar + 1.96 * tailSe, method: "mean95" },
    yearlyBands,
    maxDrawdownQuantiles: {
      p50: quantileEstimate(dd, 0.5, nDisplay),
      p95: quantileEstimate(dd, 0.95, nDisplay),
    },
    ruinProbability: proportion(acc.ruined, n, nDisplay),
    examplePaths: acc.examples,
    terminalHistogram: { binEdges: hist.binEdges, counts: hist.counts.map((c) => Math.round(c * scale)) },
  };
}

async function fingerprintOf(payload: unknown): Promise<string> {
  const text = JSON.stringify(payload);
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const buf = await subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) >>> 0;
  return h.toString(16).padStart(64, "0");
}

export function totalContributedOf(request: RunRequest): number {
  const g = request.contributionGrowth ?? 0;
  let total = request.initialAmount;
  for (let y = 0; y < request.horizonYears; y++) total += request.monthlyContribution * 12 * Math.pow(1 + g, y);
  return total;
}

export function validateRequest(r: RunRequest): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(r.horizonYears) || r.horizonYears < 1 || r.horizonYears > 50)
    errors.push("The horizon must be a whole number of years between 1 and 50.");
  if (!(r.initialAmount >= 0)) errors.push("The starting amount cannot be negative.");
  if (r.portfolios.length < 1 || r.portfolios.length > 3) errors.push("Choose between one and three portfolios.");
  for (const p of r.portfolios) {
    const sum = Object.values(p.weights).reduce((s, w) => s + w, 0);
    if (Math.abs(sum - 1) > 1e-6) errors.push(`The weights of "${p.label}" add up to ${(sum * 100).toFixed(1)}%, not 100%.`);
  }
  if (r.models.length === 0) errors.push("Choose at least one return model.");
  if ((r.models.includes("bootstrap") || r.models.includes("replay")) && r.data.kind === "assumptions")
    errors.push("The historical bootstrap and the historical replay need historical data: a bundled snapshot or an uploaded CSV.");
  if (r.data.kind === "assumptions") {
    if (r.data.assets.length === 0) errors.push("Add at least one asset.");
    if (!cholesky(r.data.correlation)) errors.push("The correlation table is not internally consistent.");
  }
  if (r.pathCount < 1000 || r.pathCount > 200_000) errors.push("The number of paths must be between 1,000 and 200,000.");
  if (r.annualFee < 0 || r.annualFee > 0.05) errors.push("The annual fee must be between 0% and 5%.");
  return errors;
}

const MOCK_REPLAY_WINDOWS = 360;
let leverRuns = 0;

export function createMockSimulation(options: MockOptions = {}): SimulationApi {
  const roundDelayMs = options.roundDelayMs ?? 180;
  return {
    validate: validateRequest,
    async engineVersion() {
      return MOCK_ENGINE_VERSION;
    },
    async run(request, onUpdate, signal) {
      const started = performance.now();
      const seed = request.seed ?? String(Math.floor(Math.random() * 2 ** 52));
      const rand = mulberry32(seedNumber(seed));
      const months = request.horizonYears * 12;
      const combos = request.portfolios.length * request.models.length;
      const simPaths = Math.max(1000, Math.min(20_000, request.pathCount, Math.floor(STEP_BUDGET / (combos * months))));
      const perRound = Math.ceil(simPaths / ROUNDS);
      const totalContributed = totalContributedOf(request);
      const accs = new Map<string, Accumulator>();
      const params = new Map<string, { m: number; sigma: number }>();
      for (const p of request.portfolios) {
        params.set(p.id, portfolioParams(p, request.data, request));
        for (const m of request.models) {
          accs.set(`${p.id}|${m}`, {
            terminal: [],
            yearly: Array.from({ length: request.horizonYears }, () => []),
            drawdown: [],
            goalHits: 0,
            ruined: 0,
            examples: [],
          });
        }
      }
      const fingerprint = await fingerprintOf({ request, seed, engine: MOCK_ENGINE_VERSION });

      const snapshot = (round: number, status: RunResult["status"]): RunResult => {
        const pathsDone = Math.min(request.pathCount, Math.round((round / ROUNDS) * request.pathCount));
        const perPortfolio: RunResult["perPortfolio"] = {};
        const modelAgreement: RunResult["modelAgreement"] = {};
        for (const p of request.portfolios) {
          perPortfolio[p.id] = {};
          const values: number[] = [];
          for (const m of request.models) {
            const built = buildMetrics(accs.get(`${p.id}|${m}`)!, request, totalContributed, Math.max(pathsDone, 1));
            // The mock replay pretends there are 360 overlapping historical windows.
            const metrics: MetricSet = m === "replay" ? { ...built, isStressTest: true, windows: MOCK_REPLAY_WINDOWS } : built;
            perPortfolio[p.id]![m] = metrics;
            values.push((metrics.goalProbability ?? metrics.lossProbability).value);
          }
          modelAgreement[p.id] = {
            metric: request.goalAmount !== undefined ? "goalProbability" : "lossProbability",
            min: Math.min(...values),
            max: Math.max(...values),
          };
        }
        return {
          status,
          pathsDone,
          pathsTotal: request.pathCount,
          perPortfolio,
          modelAgreement,
          totalContributed,
          ...(request.models.includes("bootstrap") ? { bootstrapBlockLength: { months: 14.2, method: "automatic" as const } } : {}),
          ...(request.models.includes("studentT") ? { studentTDegreesOfFreedom: 5 } : {}),
          ...(request.models.includes("replay") ? { replayWindows: MOCK_REPLAY_WINDOWS } : {}),
          warnings: [
            `Demo engine: these numbers come from a simplified stand-in that simulates ${simPaths.toLocaleString("en-US")} paths per portfolio and model, not from the real engine.`,
          ],
          provenance: {
            engineVersion: MOCK_ENGINE_VERSION,
            specVersion: "mock",
            data: request.data,
            seed,
            pathCount: request.pathCount,
            fingerprint,
            createdAt: new Date().toISOString(),
            elapsedMs: Math.round(performance.now() - started),
            workers: 1,
          },
        };
      };

      let lastRound = 0;
      for (let round = 1; round <= ROUNDS; round++) {
        if (signal?.aborted) {
          const r = snapshot(lastRound, "cancelled");
          onUpdate(r);
          return r;
        }
        for (const p of request.portfolios) {
          for (const m of request.models) {
            simulateChunk(accs.get(`${p.id}|${m}`)!, perRound, params.get(p.id)!, m, request, rand);
          }
        }
        lastRound = round;
        const r = snapshot(round, round === ROUNDS ? "final" : "interim");
        onUpdate(r);
        if (round === ROUNDS) return r;
        await new Promise((res) => setTimeout(res, roundDelayMs));
      }
      return snapshot(ROUNDS, "final");
    },
    async runLevers(base, levers, onUpdate, signal, pathCount = LEVER_PATHS) {
      // Same seed for every lever run (common random numbers), so differences come from the lever.
      const runId = `mock-levers-${++leverRuns}`;
      const fast = createMockSimulation({ roundDelayMs: 0 });
      const hasGoal = base.goalAmount !== undefined;
      const metric: LeverResult["metric"] = hasGoal ? "goalProbability" : "terminalMedian";
      const baseReq: RunRequest = { ...base, pathCount, seed: base.seed ?? "20261117" };
      const results: LeverResult[] = [];
      for (const spec of levers) {
        for (const direction of ["down", "up"] as const) {
          const value = leverValue(base, spec, direction);
          const reason = leverSkipReason(base, spec.id, value);
          results.push({ runId, lever: spec.id, direction, value, status: reason ? "skipped" : "pending", ...(reason ? { reason } : {}) });
        }
      }
      onUpdate(results.map((r) => ({ ...r })));
      const pick = (r: RunResult) => leverMetricOf(r.perPortfolio[base.portfolios[0]!.id]?.[base.models[0]!], hasGoal);
      const baseline = pick(await fast.run(baseReq, () => {}, signal));
      for (const r of results) {
        if (r.status !== "pending") continue;
        if (signal?.aborted) break;
        try {
          const req = withLever(baseReq, r.lever, r.value);
          const errors = validateRequest(req);
          if (errors.length) throw new Error(errors[0]);
          const out = await fast.run(req, () => {}, signal);
          const est = pick(out);
          if (!est || !baseline) throw new Error("The result had no value for this measure.");
          Object.assign(r, { status: "done", metric, result: est, baseline });
        } catch (e) {
          Object.assign(r, { status: "failed", reason: e instanceof Error ? e.message : String(e) });
        }
        onUpdate(results.map((x) => ({ ...x })));
        await new Promise((res) => setTimeout(res, roundDelayMs / 6));
      }
      return results.map((x) => ({ ...x }));
    },
  };
}
