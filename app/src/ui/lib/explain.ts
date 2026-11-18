// Beginner explanations for every line, band and number on the results page (backlog A2).
// Written for readers with no finance background. Wording rules (no advice language; enforced by FORBIDDEN_PHRASES in src/ui/lib/wording.ts):
// describe what the simulation shows, never what to do, never a prediction.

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
      looks: "Top edge of the light band",
      name: "95th percentile",
      text: `A future where markets went much better than usual. Only 1 in 20 ${u.plural} ends higher.`,
    },
    {
      key: "p75",
      looks: "Top edge of the dark band",
      name: "75th percentile",
      text: `A future where markets went better than usual. 1 in 4 ${u.plural} ends higher.`,
    },
    {
      key: "p50",
      looks: "Middle line",
      name: "median, 50th percentile",
      text: `Half of the ${u.plural} end above this line and half end below it. It is a typical outcome, not "nothing changes": it already includes the usual ups and downs and everything you pay in.`,
    },
    {
      key: "p25",
      looks: "Bottom edge of the dark band",
      name: "25th percentile",
      text: `A future where markets went worse than usual. 1 in 4 ${u.plural} ends lower.`,
    },
    {
      key: "p5",
      looks: "Bottom edge of the light band",
      name: "5th percentile",
      text: `A future where markets went much worse than usual. Only 1 in 20 ${u.plural} ends lower.`,
    },
  ];
}

/** Plain explanations for the key figures beside the histogram. */
export function figureExplanations(u: Unit = SIMULATED) {
  return {
    middle: `Line up all ${u.plural} from lowest to highest ending value: this is the one in the middle. It is a typical result, not a promise and not "no change".`,
    badCase: `1 in 20 ${u.plural} ends below this amount. The other 19 end above it.`,
    worstAverage: `Take the worst 1 in 20 ${u.plural} and average their ending values. It shows how bad the bad cases are, not just where they start.`,
    loss: `The share of ${u.plural} that end with less money than you put in over the whole period. Fees are already taken out of the ending value.`,
    ruin: `The share of ${u.plural} where the withdrawals use up all the money before the end.`,
    drawdown: `The biggest drop from a high point to a later low along the way, as a share of that high. A plan can end well and still fall a long way first.`,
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
      term: "What is being simulated",
      text:
        u === PAST_PERIODS
          ? STRESS_TEST_PLAIN
          : "The simulator plays your plan through many possible futures. In each one, markets move differently, month by month. None of them is a forecast; together they show how wide the range of outcomes is under your assumptions.",
    },
    {
      term: "The bands on the first chart",
      text: `The dark band holds the middle half of the ${u.plural}. The light band holds 9 in 10. The wider the bands, the less predictable the result.`,
    },
    ...lineExplanations(u).map((l) => ({ term: `${l.looks} (${l.name})`, text: l.text })),
    {
      term: "The bars on the second chart",
      text: `Each bar counts how many ${u.plural} end in that range of values after the last year. Tall bars are common outcomes; the thin tails on each side are rare ones.`,
    },
    { term: "Average of the worst cases", text: figureExplanations(u).worstAverage },
    { term: "Drawdown", text: figureExplanations(u).drawdown },
    // The replay has no simulation range: its periods are counted, not sampled.
    ...(u === PAST_PERIODS ? [] : [{ term: "Simulation range (confidence interval)", text: INTERVAL_PLAIN }]),
  ];
}
