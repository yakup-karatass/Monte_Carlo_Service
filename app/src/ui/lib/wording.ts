// Plain-language sentences for results. Rules (risks_and_compliance.md §3): no advice wording,
// no certainty, always "under these assumptions", and every interval says it covers
// simulation error only (methodology.md §5.5).

import type { Estimate, ModelId } from "../../contracts/types";
import { formatInt, formatMoney, formatPct } from "./format";
import { SIMULATED, type Unit } from "./explain";

export const DISCLAIMER =
  "Educational simulation. Results are hypothetical and depend on the assumptions shown. This is not investment advice.";

export const INTERVAL_SCOPE =
  "This range covers simulation error only. It does not cover whether the model or your assumptions are right.";

export const MODEL_NAMES: Record<ModelId, string> = {
  lognormal: "Lognormal model",
  studentT: "Student-t model",
  bootstrap: "Historical bootstrap",
  replay: "Historical replay",
};

export const MODEL_SHORT: Record<ModelId, string> = {
  lognormal: "lognormal",
  studentT: "Student-t",
  bootstrap: "bootstrap",
  replay: "replay",
};

/** Fixed display order of the models; the first chosen one is shown in the headline. */
export const MODEL_ORDER: readonly ModelId[] = ["lognormal", "studentT", "bootstrap", "replay"];

/** One plain-language line per model, for the planner and the results. */
export const MODEL_BLURBS: Record<ModelId, string> = {
  lognormal: "Smooth random returns from the average and volatility. Tends to understate extreme months.",
  studentT: "Fat tails: big moves, up and down, happen more often than in the lognormal model. Same average and volatility.",
  bootstrap: "Replays blocks of real past months in random order. Cannot produce anything worse than the history it has.",
  replay: "Your plan run through every real past period of the same length, in the order it happened. A stress test, not a probability.",
};

/** Models that need historical data (a bundled snapshot or an uploaded CSV). */
export const HISTORICAL_MODELS: ReadonlySet<ModelId> = new Set<ModelId>(["bootstrap", "replay"]);

/** Digits for a probability so the interval is visibly different from the point at this precision. */
export function probDigits(e: Estimate): number {
  const width = (e.ciHigh - e.ciLow) * 100;
  return width < 2 ? 1 : 0;
}

export function rangeText(e: Estimate): string {
  let d = probDigits(e);
  // Add decimals until the two ends differ, e.g. a probability near 0 ("between 0% and 0.004%").
  while (d < 3 && formatPct(e.ciLow, d) === formatPct(e.ciHigh, d)) d++;
  if (e.ciLow <= 0 && formatPct(e.ciHigh, d) === formatPct(0, d)) return "below 0.001%";
  return `between ${formatPct(e.ciLow, d)} and ${formatPct(e.ciHigh, d)}`;
}

/** Whole percent for headlines, with "<1%" and ">99%" so a rare or near-certain result never rounds to 0% or 100%. */
export function wholePct(p: number): string {
  if (p > 0 && p < 0.005) return "<1%";
  if (p < 1 && p > 0.995) return ">99%";
  return formatPct(p, 0);
}

/** The exact figure for the details area (one more decimal than the headline). */
export function exactPct(p: Estimate): string {
  return formatPct(p.value, Math.max(1, probDigits(p)));
}

export interface Headline {
  /** The big figure, e.g. "41%". */
  figure: string;
  /** The rest of the sentence after the figure. */
  sentence: string;
  /** Plain words for the interval. */
  interval: string;
  /** 0..100, for the 100-futures picture. */
  outOf100: number;
}

export function goalHeadline(p: Estimate, goal: number, currency: string, years: number, interim: boolean): Headline {
  return {
    figure: wholePct(p.value),
    sentence: `of simulated paths reach ${formatMoney(goal, currency)} within ${years} ${years === 1 ? "year" : "years"}, under these assumptions.`,
    interval: `${interim ? "So far, the" : "The"} simulation puts this ${rangeText(p)}.`,
    outOf100: Math.round(p.value * 100),
  };
}

export function lossHeadline(p: Estimate, contributed: number, currency: string, years: number, interim: boolean): Headline {
  return {
    figure: wholePct(p.value),
    sentence: `of simulated paths end below the ${formatMoney(contributed, currency)} paid in over ${years} ${years === 1 ? "year" : "years"}, under these assumptions.`,
    interval: `${interim ? "So far, the" : "The"} simulation puts this ${rangeText(p)}.`,
    outOf100: Math.round(p.value * 100),
  };
}

export function worstFiveText(p5: Estimate, currency: string, unit: Unit = SIMULATED): string {
  return `In the worst 5 out of 100 ${unit.plural}, the plan ends below ${formatMoney(p5.value, currency)}.`;
}

export function cvarText(cvar: Estimate, currency: string, unit: Unit = SIMULATED): string {
  return `Across those worst 5 ${unit.plural} in 100, the average ending value is ${formatMoney(cvar.value, currency)}.`;
}

export function drawdownText(p50: Estimate, p95: Estimate, unit: Unit = SIMULATED): string {
  return `In a typical ${unit.one}, the largest fall from a previous high is ${formatPct(p50.value, 0)}. In 1 out of 20, it is ${formatPct(p95.value, 0)} or more.`;
}

export function agreementText(min: number, max: number, metric: "goalProbability" | "lossProbability", models: number): string {
  const what = metric === "goalProbability" ? "chance of reaching the goal" : "chance of ending below what was paid in";
  if (models < 2) return `Only one model was run, so there is no model comparison for the ${what}.`;
  const lo = formatPct(min, 0);
  const hi = formatPct(max, 0);
  if (lo === hi) return `${models === 2 ? "Both models give" : `All ${models} models give`} about ${lo} for the ${what}.`;
  return `Depending on the model, the ${what} is roughly ${lo} to ${hi}. That spread is a rough sign of model error, which the intervals do not include.`;
}

/**
 * Headline for the historical replay (methodology §3.4). The windows overlap, so the share is a
 * count of past periods, never "a chance": no probability wording and no simulation interval.
 */
export function stressHeadline(
  share: Estimate,
  windows: number,
  kind: "goal" | "loss",
  amount: number,
  currency: string,
  years: number,
): Headline {
  const hits = Math.round(share.value * windows);
  const span = `${years}-year`;
  return {
    figure: `${formatInt(hits)} of ${formatInt(windows)}`,
    sentence:
      kind === "goal"
        ? `past ${span} periods in the data would have reached ${formatMoney(amount, currency)} with this plan.`
        : `past ${span} periods in the data would have ended below the ${formatMoney(amount, currency)} paid in.`,
    interval: `Stress test: these ${formatInt(windows)} periods overlap and share most of their months, so this count is not a chance of what comes next.`,
    outOf100: Math.round(share.value * 100),
  };
}

/** Words that must never appear in UI copy (risks_and_compliance.md §3, wording checklist). */
export const FORBIDDEN_PHRASES = [
  /you should/i,
  /we recommend/i,
  /is recommended/i,
  /\bbest\b/i,
  /guarantee/i,
  /\bwill (?:reach|earn|grow|make|lose)\b/i,
];
