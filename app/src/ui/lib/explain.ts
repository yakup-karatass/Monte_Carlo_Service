// Beginner explanations for every line, band and number on the results page (backlog A2).
// Written for readers with no finance background. Wording rules (no advice language; enforced by FORBIDDEN_PHRASES in src/ui/lib/wording.ts):
// describe what the simulation shows, never what to do, never a prediction.

import { t } from "../i18n";

/** What one "future" is called: simulated futures, or real past periods for the replay. */
export interface Unit {
  /** "simulated futures" | "past periods" */
  plural: string;
  /** "simulated future" | "past period" */
  one: string;
}

export const SIMULATED: Unit = { plural: "simulated futures", one: "simulated future" };
export const PAST_PERIODS: Unit = { plural: "past periods", one: "past period" };

export interface LineExplanation {
  /** Stable key, also used for tests. */
  key: "p95" | "p75" | "p50" | "p25" | "p5";
  /** What the reader sees on the chart. */
  looks: string;
  /** The technical name, shown small. */
  name: string;
  /** One or two plain sentences. */
  text: string;
}

/** The five chart lines, top to bottom. */
export function lineExplanations(u: Unit = SIMULATED): LineExplanation[] {
  return [
    {
      key: "p95",
      looks: t("Top edge of the light band"),
      name: t("95th percentile"),
      text: t("A future where markets went much better than usual. Only 1 in 20 {units} ends higher.", { units: t(u.plural) }),
    },
    {
      key: "p75",
      looks: t("Top edge of the dark band"),
      name: t("75th percentile"),
      text: t("A future where markets went better than usual. 1 in 4 {units} ends higher.", { units: t(u.plural) }),
    },
    {
      key: "p50",
      looks: t("Middle line"),
      name: t("median, 50th percentile"),
      text: t("Half of the {units} end above this line and half end below it. It is a typical outcome, not \"nothing changes\": it already includes the usual ups and downs and everything you pay in.", { units: t(u.plural) }),
    },
    {
      key: "p25",
      looks: t("Bottom edge of the dark band"),
      name: t("25th percentile"),
      text: t("A future where markets went worse than usual. 1 in 4 {units} ends lower.", { units: t(u.plural) }),
    },
    {
      key: "p5",
      looks: t("Bottom edge of the light band"),
      name: t("5th percentile"),
      text: t("A future where markets went much worse than usual. Only 1 in 20 {units} ends lower.", { units: t(u.plural) }),
    },
  ];
}

/** Plain explanations for the key figures beside the histogram. */
export function figureExplanations(u: Unit = SIMULATED) {
  return {
    middle: t("Line up all {units} from lowest to highest ending value: this is the one in the middle. It is a typical result, not a promise and not \"no change\".", { units: t(u.plural) }),
    badCase: t("1 in 20 {units} ends below this amount. The other 19 end above it.", { units: t(u.plural) }),
    worstAverage: t("Take the worst 1 in 20 {units} and average their ending values. It shows how bad the bad cases are, not just where they start.", { units: t(u.plural) }),
    loss: t("The share of {units} that end with less money than you put in over the whole period. Fees are already taken out of the ending value.", { units: t(u.plural) }),
    ruin: t("The share of {units} where the withdrawals use up all the money before the end.", { units: t(u.plural) }),
    drawdown: t("The biggest drop from a high point to a later low along the way, as a share of that high. A plan can end well and still fall a long way first."),
  };
}

/** The confidence interval, stated so it cannot be read as certainty about the future. */
export const INTERVAL_PLAIN =
  "The simulation range shows how precise the simulation is, not how certain the future is. Running more futures makes it narrower; it says nothing about whether the model or your assumptions are right.";

export const STRESS_TEST_PLAIN =
  "Historical replay runs your plan through every real past period of the same length, one after another in the order it happened. Neighbouring periods share most of their months, so the results are a stress test: they show what the past would have done to this plan, not how likely anything is.";

/** Short guide entries for the "What am I looking at?" panel. */
export function guideEntries(u: Unit = SIMULATED): Array<{ term: string; text: string }> {
  return [
    {
      term: t("What is being simulated"),
      text:
        u === PAST_PERIODS
          ? t(STRESS_TEST_PLAIN)
          : t("The simulator plays your plan through many possible futures. In each one, markets move differently, month by month. None of them is a forecast; together they show how wide the range of outcomes is under your assumptions."),
    },
    {
      term: t("The bands on the first chart"),
      text: t("The dark band holds the middle half of the {units}. The light band holds 9 in 10. The wider the bands, the less predictable the result.", { units: t(u.plural) }),
    },
    ...lineExplanations(u).map((l) => ({ term: `${l.looks} (${l.name})`, text: l.text })),
    {
      term: t("The bars on the second chart"),
      text: t("Each bar counts how many {units} end in that range of values after the last year. Tall bars are common outcomes; the thin tails on each side are rare ones.", { units: t(u.plural) }),
    },
    { term: t("Average of the worst cases"), text: figureExplanations(u).worstAverage },
    { term: t("Drawdown"), text: figureExplanations(u).drawdown },
    // The replay has no simulation range: its periods are counted, not sampled.
    ...(u === PAST_PERIODS ? [] : [{ term: t("Simulation range (confidence interval)"), text: t(INTERVAL_PLAIN) }]),
  ];
}

/**
 * Information note shown when the Student-t model ran. It explains how the figures were calculated;
 * it is not a warning. ν is fixed rather than estimated: a few decades of monthly data hold too few
 * extreme months to measure tail thickness reliably (docs/methodology.md §3.3).
 */
export function studentTInfo(nu: number): string {
  return t(
    "The Student-t model lets very good and very bad months happen more often than the smooth lognormal model does, the way real markets behave in a crisis. It uses the same average returns, ups and downs, and links between investments. How often those extreme months come is set to a fixed, widely used value (ν = {nu}), because a few decades of history contain too few crisis months to measure it reliably.",
    { nu },
  );
}
