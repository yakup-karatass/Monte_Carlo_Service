// Plain-language sentences for results. Rules (no advice language; FORBIDDEN_PHRASES below): no advice wording,
// no certainty, always "under these assumptions", and every interval says it covers
// simulation error only (docs/methodology.md §5.5).

import type { Estimate, ModelId } from "../../contracts/types";
import { formatInt, formatMoney, formatPct } from "./format";
import { SIMULATED, type Unit } from "./explain";
import { t } from "../i18n";

// DISCLAIMER, INTERVAL_SCOPE and the model tables are English source strings: render them with t().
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
  if (e.ciLow <= 0 && formatPct(e.ciHigh, d) === formatPct(0, d)) return t("below {pct}", { pct: formatPct(0.00001, 3) });
  return t("between {lo} and {hi}", { lo: formatPct(e.ciLow, d), hi: formatPct(e.ciHigh, d) });
}

/** Whole percent for headlines, with "<1%" and ">99%" so a rare or near-certain result never rounds to 0% or 100%. */
export function wholePct(p: number): string {
  if (p > 0 && p < 0.005) return `<${formatPct(0.01, 0)}`;
  if (p < 1 && p > 0.995) return `>${formatPct(0.99, 0)}`;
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
    sentence: t(years === 1 ? "of simulated paths reach {goal} within {years} year, under these assumptions." : "of simulated paths reach {goal} within {years} years, under these assumptions.", { goal: formatMoney(goal, currency), years }),
    interval: t(interim ? "So far, the simulation puts this {range}." : "The simulation puts this {range}.", { range: rangeText(p) }),
    outOf100: Math.round(p.value * 100),
  };
}

export function lossHeadline(p: Estimate, contributed: number, currency: string, years: number, interim: boolean): Headline {
  return {
    figure: wholePct(p.value),
    sentence: t(years === 1 ? "of simulated paths end below the {paid} paid in over {years} year, under these assumptions." : "of simulated paths end below the {paid} paid in over {years} years, under these assumptions.", { paid: formatMoney(contributed, currency), years }),
    interval: t(interim ? "So far, the simulation puts this {range}." : "The simulation puts this {range}.", { range: rangeText(p) }),
    outOf100: Math.round(p.value * 100),
  };
}

export function worstFiveText(p5: Estimate, currency: string, unit: Unit = SIMULATED): string {
  return t("In the worst 5 out of 100 {units}, the plan ends below {value}.", { units: t(unit.plural), value: formatMoney(p5.value, currency) });
}

export function cvarText(cvar: Estimate, currency: string, unit: Unit = SIMULATED): string {
  return t("Across those worst 5 {units} in 100, the average ending value is {value}.", { units: t(unit.plural), value: formatMoney(cvar.value, currency) });
}

export function drawdownText(p50: Estimate, p95: Estimate, unit: Unit = SIMULATED): string {
  return t("In a typical {unit}, the largest fall from a previous high is {typical}. In 1 out of 20, it is {bad} or more.", { unit: t(unit.one), typical: formatPct(p50.value, 0), bad: formatPct(p95.value, 0) });
}

export function agreementText(min: number, max: number, metric: "goalProbability" | "lossProbability", models: number): string {
  const what = t(metric === "goalProbability" ? "chance of reaching the goal" : "chance of ending below what was paid in");
  if (models < 2) return t("Only one model was run, so there is no model comparison for the {what}.", { what });
  const lo = formatPct(min, 0);
  const hi = formatPct(max, 0);
  if (lo === hi) return t(models === 2 ? "Both models give about {pct} for the {what}." : "All {n} models give about {pct} for the {what}.", { n: models, pct: lo, what });
  return t("Depending on the model, the {what} is roughly {lo} to {hi}. That spread is a rough sign of model error, which the intervals do not include.", { what, lo, hi });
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
  return {
    figure: t("{hits} of {windows}", { hits: formatInt(hits), windows: formatInt(windows) }),
    sentence:
      kind === "goal"
        ? t("past {years}-year periods in the data would have reached {amount} with this plan.", { years, amount: formatMoney(amount, currency) })
        : t("past {years}-year periods in the data would have ended below the {amount} paid in.", { years, amount: formatMoney(amount, currency) }),
    interval: t("Stress test: these {windows} periods overlap and share most of their months, so this count is not a chance of what comes next.", { windows: formatInt(windows) }),
    outOf100: Math.round(share.value * 100),
  };
}

/** Words that must never appear in UI copy (project wording rules). */
/** Turkish equivalents, checked on the Turkish interface text (i18n.test.ts). */
export const FORBIDDEN_PHRASES_TR = [
  /yapmal[ıi]s[ıi]n/i,
  /[öo]neri(?:yoruz|riz)/i,
  /tavsiye ederiz/i,
  /en iyi/i,
  /garanti/i,
  /kesinlikle (?:kazan|ula[şs])/i,
];

export const FORBIDDEN_PHRASES = [
  /you should/i,
  /we recommend/i,
  /is recommended/i,
  /\bbest\b/i,
  /guarantee/i,
  /\bwill (?:reach|earn|grow|make|lose)\b/i,
];
