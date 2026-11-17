import { useMemo } from "react";
import { Field } from "../components/common";
import { currencySymbol } from "../lib/format";
import type { StepProps } from "./types";

const COMMON = ["EUR", "USD", "GBP", "CHF", "JPY", "CNY", "INR", "TRY", "CAD", "AUD", "SEK", "NOK", "DKK", "PLN", "BRL", "MXN", "ZAR", "KRW", "SGD", "HKD", "NZD"];

function currencyOptions(): Array<{ code: string; name: string }> {
  let all: string[] = COMMON;
  try {
    const supported = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("currency");
    if (supported?.length) all = [...COMMON, ...supported.filter((c) => !COMMON.includes(c))];
  } catch {
    /* older browsers: the common list is enough */
  }
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames("en", { type: "currency" });
  } catch {
    names = null;
  }
  return all.map((code) => ({ code, name: names?.of(code) ?? code }));
}

export function PlanStep({ draft, update, errors, warnings, show }: StepProps) {
  const options = useMemo(currencyOptions, []);
  const sym = currencySymbol(draft.currency);
  const err = (k: string) => (show ? errors[k] : undefined);
  return (
    <div className="step-body">
      <fieldset className="choice-group">
        <legend>What do you want to find out?</legend>
        <div className="choices">
          <label className="choice">
            <input
              type="radio"
              name="template"
              value="goal"
              checked={draft.template === "goal"}
              onChange={() => update((d) => ({ ...d, template: "goal" }))}
            />
            <span>
              <strong>Will my plan reach a goal?</strong>
              <span className="desc">The chance of reaching a target amount, for one to three portfolios.</span>
            </span>
          </label>
          <label className="choice">
            <input
              type="radio"
              name="template"
              value="compare"
              checked={draft.template === "compare"}
              onChange={() => update((d) => ({ ...d, template: "compare" }))}
            />
            <span>
              <strong>How do portfolios compare?</strong>
              <span className="desc">Two or three portfolios side by side. A goal is optional.</span>
            </span>
          </label>
        </div>
      </fieldset>

      <div className="grid-2">
        <Field id="currency" label="Currency" hint="Used for display only. All returns are assumed to be in this currency." error={err("currency")}>
          {(aria) => (
            <select className="select" {...aria} value={draft.currency} onChange={(e) => update((d) => ({ ...d, currency: e.target.value }))}>
              {options.map((o) => (
                <option key={o.code} value={o.code}>
                  {o.code}: {o.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="horizonYears" label="How many years?" hint="From 1 to 50." error={err("horizonYears")}>
          {(aria) => (
            <div className="input-affix">
              <input
                className="input"
                inputMode="numeric"
                autoComplete="off"
                {...aria}
                value={draft.horizonYears}
                onChange={(e) => update((d) => ({ ...d, horizonYears: e.target.value }))}
              />
              <span className="affix">years</span>
            </div>
          )}
        </Field>
        <Field id="initialAmount" label="How much do you have now?" hint="The amount invested at the start. Enter 0 if none." error={err("initialAmount")}>
          {(aria) => (
            <div className="input-affix">
              <span className="affix">{sym}</span>
              <input
                className="input"
                inputMode="decimal"
                autoComplete="off"
                {...aria}
                value={draft.initialAmount}
                onChange={(e) => update((d) => ({ ...d, initialAmount: e.target.value }))}
              />
            </div>
          )}
        </Field>
        <Field
          id="monthlyContribution"
          label="How much each month?"
          hint="Added at the end of every month. Use a minus sign for a withdrawal, for example -500."
          error={err("monthlyContribution")}
        >
          {(aria) => (
            <div className="input-affix">
              <span className="affix">{sym}</span>
              <input
                className="input"
                inputMode="decimal"
                autoComplete="off"
                {...aria}
                value={draft.monthlyContribution}
                onChange={(e) => update((d) => ({ ...d, monthlyContribution: e.target.value }))}
              />
              <span className="affix">per month</span>
            </div>
          )}
        </Field>
        <Field
          id="contributionGrowthPct"
          label="Raise the monthly amount each year by"
          hint="For example 2 to add 2% more every year, in step with a rising salary. Leave 0 to keep it the same."
          error={err("contributionGrowthPct")}
          warning={warnings.contributionGrowthPct}
        >
          {(aria) => (
            <div className="input-affix">
              <input
                className="input"
                inputMode="decimal"
                autoComplete="off"
                {...aria}
                value={draft.contributionGrowthPct}
                onChange={(e) => update((d) => ({ ...d, contributionGrowthPct: e.target.value }))}
              />
              <span className="affix">% / yr</span>
            </div>
          )}
        </Field>
        <Field
          id="goalAmount"
          label={draft.template === "goal" ? "What amount do you want to reach?" : "Goal amount (optional)"}
          hint={
            draft.inflationAdjusted
              ? "In today's money: inflation is taken out of the results (you can change this under Options)."
              : "In future money: inflation is not taken out (you can change this under Options)."
          }
          error={err("goalAmount")}
          warning={warnings.goalAmount}
        >
          {(aria) => (
            <div className="input-affix">
              <span className="affix">{sym}</span>
              <input
                className="input"
                inputMode="decimal"
                autoComplete="off"
                {...aria}
                value={draft.goalAmount}
                onChange={(e) => update((d) => ({ ...d, goalAmount: e.target.value }))}
              />
            </div>
          )}
        </Field>
      </div>
    </div>
  );
}
