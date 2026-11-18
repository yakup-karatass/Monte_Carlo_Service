// "What changes the answer" (DEF-1): which inputs to move, by how much, and the plain sentences
// that describe the result. Wording rules (no advice language; enforced by FORBIDDEN_PHRASES in src/ui/lib/wording.ts): describe what the
// simulation shows when one input changes; never say what to do.

import type { Estimate, LeverId, LeverResult, LeverSpec, MetricSet, RunRequest } from "../../contracts/types";
import { formatMoney } from "./format";
import { wholePct } from "./wording";
import { t } from "../i18n";

export const LEVER_ORDER: readonly LeverId[] = ["monthlyContribution", "horizonYears", "goalAmount", "initialAmount"];

/** Paths per lever run (contract default). */
export const LEVER_PATHS = 10_000;

/** Rounds to two significant digits: 2,345 -> 2,300; 15,000 -> 15,000. */
export function roundNice(x: number): number {
  if (!(x > 0)) return 0;
  const unit = 10 ** (Math.floor(Math.log10(x)) - 1);
  return Math.round(x / unit) * unit;
}

/** The levers for a request, with steps that make sense for its size. */
export function leverSpecs(r: RunRequest): LeverSpec[] {
  const specs: LeverSpec[] = [];
  const monthly = Math.abs(r.monthlyContribution);
  specs.push({ id: "monthlyContribution", step: Math.max(100, roundNice(monthly * 0.25)) });
  specs.push({ id: "horizonYears", step: 3 });
  if (r.goalAmount !== undefined && r.goalAmount > 0) specs.push({ id: "goalAmount", step: roundNice(r.goalAmount * 0.1) });
  if (r.initialAmount > 0) specs.push({ id: "initialAmount", step: roundNice(r.initialAmount * 0.1) });
  return specs;
}

export function baseValue(r: RunRequest, id: LeverId): number {
  if (id === "goalAmount") return r.goalAmount ?? 0;
  return r[id];
}

export function leverValue(r: RunRequest, spec: LeverSpec, direction: "down" | "up"): number {
  return baseValue(r, spec.id) + (direction === "up" ? spec.step : -spec.step);
}

/** Why a moved value cannot be simulated, or null if it can. */
export function leverSkipReason(r: RunRequest, id: LeverId, value: number): string | null {
  switch (id) {
    case "horizonYears":
      return value < 1 || value > 50 ? t("The number of years has to stay between 1 and 50.") : null;
    case "goalAmount":
      return value <= 0 ? t("The goal has to stay above 0.") : null;
    case "initialAmount":
      if (value < 0) return t("The starting amount cannot go below 0.");
      return value === 0 && r.monthlyContribution <= 0 ? t("With nothing at the start, there would be nothing to invest.") : null;
    case "monthlyContribution":
      if (Math.sign(value) !== Math.sign(r.monthlyContribution) && r.monthlyContribution !== 0 && value !== 0)
        return t("This would turn a monthly payment into a withdrawal, or the other way round.");
      return r.initialAmount === 0 && value <= 0 ? t("With nothing at the start, the monthly amount has to stay above 0.") : null;
  }
}

/** The request with one input moved. */
export function withLever(r: RunRequest, id: LeverId, value: number): RunRequest {
  return { ...r, [id]: value };
}

/** "With €500 a month instead of €400". Describes the change; never tells anyone to make it. */
export function leverSentence(r: RunRequest, id: LeverId, value: number): string {
  const m = (v: number) => formatMoney(v, r.currency);
  const base = baseValue(r, id);
  switch (id) {
    case "monthlyContribution":
      if (value < 0 && base < 0) return t("Taking out {value} a month instead of {base}", { value: m(-value), base: m(-base) });
      return t("With {value} a month instead of {base}", { value: m(value), base: m(base) });
    case "horizonYears":
      return t(value === 1 ? "Over {value} year instead of {base}" : "Over {value} years instead of {base}", { value, base });
    case "goalAmount":
      return t("With a goal of {value} instead of {base}", { value: m(value), base: m(base) });
    case "initialAmount":
      return t("Starting with {value} instead of {base}", { value: m(value), base: m(base) });
  }
}

/** The lever metric from a result's metrics: goal probability if there is a goal, else the median. */
export function leverMetricOf(m: MetricSet | undefined, hasGoal: boolean): Estimate | undefined {
  if (!m) return undefined;
  return hasGoal ? m.goalProbability : m.terminalQuantiles.p50;
}

export function formatLeverValue(metric: LeverResult["metric"], e: Estimate, currency: string): string {
  return metric === "terminalMedian" ? formatMoney(e.value, currency, true) : wholePct(e.value);
}

/** "+9 points", "-4 points", "about the same". */
export function changeText(metric: LeverResult["metric"], from: Estimate, to: Estimate, currency: string): string {
  if (metric === "terminalMedian") {
    const d = to.value - from.value;
    if (Math.abs(d) < Math.abs(from.value) * 0.005) return t("about the same");
    return `${d > 0 ? "+" : "-"}${formatMoney(Math.abs(d), currency, true)}`;
  }
  const pts = Math.round((to.value - from.value) * 100);
  if (pts === 0) return t("about the same");
  return t(Math.abs(pts) === 1 ? "{sign}{n} point" : "{sign}{n} points", { sign: pts > 0 ? "+" : "-", n: Math.abs(pts) });
}
