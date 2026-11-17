import type { ModelId } from "../../contracts/types";
import { Field, Term } from "../components/common";
import { formatInt } from "../lib/format";
import { HISTORICAL_MODELS, MODEL_BLURBS, MODEL_NAMES, MODEL_ORDER } from "../lib/wording";
import { autoModels, historicalAvailable, PATH_COUNTS, sourceHasInflation } from "./draft";
import type { StepProps } from "./types";

const MODEL_TITLES: Record<ModelId, string> = {
  lognormal: "Lognormal",
  studentT: "Student-t (fat tails)",
  bootstrap: "Historical bootstrap",
  replay: "Historical replay",
};

export function OptionsStep({ draft, update, errors, warnings, show }: StepProps) {
  const err = (k: string) => (show ? errors[k] : undefined);
  const hasInfl = sourceHasInflation(draft);
  const canHistorical = historicalAvailable(draft);
  const toggleModel = (m: ModelId, on: boolean) =>
    update((d) => {
      const set = new Set(d.models);
      if (on) set.add(m);
      else set.delete(m);
      // Fixed order: the first model is the one shown in the headline.
      return { ...d, models: MODEL_ORDER.filter((x) => set.has(x)) };
    });
  const setAuto = (on: boolean) => update((d) => ({ ...d, modelsAuto: on, models: on ? autoModels(d.dataMode) : d.models }));

  return (
    <div className="step-body">
      <div className="grid-2">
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
        <Field id="annualFeePct" label="Yearly fees" hint="All costs per year, taken monthly. For example 0.2 for 0.2%." error={err("annualFeePct")}>
          {(aria) => (
            <div className="input-affix">
              <input
                className="input"
                inputMode="decimal"
                autoComplete="off"
                {...aria}
                value={draft.annualFeePct}
                onChange={(e) => update((d) => ({ ...d, annualFeePct: e.target.value }))}
              />
              <span className="affix">% / yr</span>
            </div>
          )}
        </Field>
        {draft.dataMode === "preset" ? (
          <div className="field">
            <p className="hint" data-testid="preset-inflation">
              The simple ranges are already after inflation, so results are in today's money and no extra inflation rate is used.
            </p>
          </div>
        ) : (
        <div className="field">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={draft.inflationAdjusted}
              onChange={(e) => update((d) => ({ ...d, inflationAdjusted: e.target.checked }))}
            />
            <span>
              <strong>Show results in today's money</strong>
              <span className="hint" style={{ display: "block" }}>
                Takes inflation out, so amounts keep today's buying power.
              </span>
            </span>
          </label>
          {draft.inflationAdjusted && hasInfl && (
            <p className="hint">Inflation comes from the inflation series in your data, month by month.</p>
          )}
          {draft.inflationAdjusted && !hasInfl && (
            <Field id="inflationPct" label="Yearly inflation" hint="A fixed rate, spread evenly over the months." error={err("inflationPct")}>
              {(aria) => (
                <div className="input-affix">
                  <input
                    className="input"
                    inputMode="decimal"
                    autoComplete="off"
                    {...aria}
                    value={draft.inflationPct}
                    onChange={(e) => update((d) => ({ ...d, inflationPct: e.target.value }))}
                  />
                  <span className="affix">% / yr</span>
                </div>
              )}
            </Field>
          )}
        </div>
        )}
      </div>

      <fieldset className="choice-group">
        <legend>
          <Term explain="Over time, assets that grew faster take up more of the portfolio. Rebalancing sells some of them and buys the others to get back to the chosen shares.">
            Rebalancing
          </Term>
        </legend>
        <div className="choices">
          {(
            [
              ["yearly", "Once a year", "Back to the chosen shares every 12 months."],
              ["monthly", "Every month", "Back to the chosen shares every month."],
              ["none", "Never", "Shares drift with the markets."],
            ] as const
          ).map(([id, title, desc]) => (
            <label className="choice" key={id}>
              <input type="radio" name="rebalancing" checked={draft.rebalancing === id} onChange={() => update((d) => ({ ...d, rebalancing: id }))} />
              <span>
                <strong>{title}</strong>
                <span className="desc">{desc}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="choice-group" id="models">
        <legend>Return models</legend>
        <label className="checkbox" style={{ paddingTop: 0 }}>
          <input type="checkbox" checked={draft.modelsAuto} onChange={(e) => setAuto(e.target.checked)} />
          <span>
            <strong>Choose the models for me</strong>
            <span className="hint" style={{ display: "block" }}>
              {draft.modelsAuto
                ? `Using ${draft.models.map((m) => MODEL_NAMES[m]).join(", ")}. Running more than one shows how much the answer depends on the model.`
                : "Pick the models yourself below."}
            </span>
          </span>
        </label>
        {!draft.modelsAuto && (
        <div className="choices">
          {MODEL_ORDER.map((m) => {
            const needsData = HISTORICAL_MODELS.has(m);
            const disabled = needsData && !canHistorical;
            return (
              <label className={`choice${disabled ? " is-disabled" : ""}`} key={m}>
                <input
                  type="checkbox"
                  disabled={disabled}
                  aria-describedby={`model-${m}-note`}
                  checked={draft.models.includes(m)}
                  onChange={(e) => toggleModel(m, e.target.checked)}
                />
                <span>
                  <strong>
                    {MODEL_TITLES[m]}
                    {m === "replay" && <span className="tag">Stress test</span>}
                  </strong>
                  <span className="desc" id={`model-${m}-note`}>
                    {MODEL_BLURBS[m]}
                    {disabled && " Needs historical data: choose real US history or upload a CSV above."}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        )}
        {err("models") && <p className="field-error">{err("models")}</p>}
        <p className="hint" style={{ marginTop: 8 }}>
          Running more than one shows how much the answer depends on the model. Each extra model adds to the run time.
        </p>
      </fieldset>

      <div className="grid-2">
        <Field id="pathCount" label="Number of simulated paths" hint="More paths give narrower intervals and take longer.">
          {(aria) => (
            <select className="select" {...aria} value={draft.pathCount} onChange={(e) => update((d) => ({ ...d, pathCount: Number(e.target.value) }))}>
              {PATH_COUNTS.map((n) => (
                <option key={n} value={n}>
                  {formatInt(n)}
                  {n === 100_000 ? " (default)" : ""}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field
          id="seed"
          label="Seed (optional)"
          hint="The same seed and inputs give the same numbers. Leave empty for a random seed."
          error={err("seed")}
        >
          {(aria) => (
            <input
              className="input"
              inputMode="numeric"
              autoComplete="off"
              {...aria}
              value={draft.seed}
              onChange={(e) => update((d) => ({ ...d, seed: e.target.value }))}
            />
          )}
        </Field>
      </div>
    </div>
  );
}
