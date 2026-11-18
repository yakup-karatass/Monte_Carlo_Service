// Step 2 of the planner, "What you invest in" (DEF-2, D5/D8). Beginners pick a cautious, middle
// or hopeful range and split their money between stocks, bonds and cash. Everything expert (own
// numbers, real history, CSV upload, more mixes, fees, inflation, rebalancing, models, paths,
// seed) sits in one folded "Advanced" section.
import { useEffect, useState } from "react";
import type { PresetLevel, PresetSet } from "../../contracts/types";
import { Field, Icon, Notice } from "../components/common";
import { formatPct, parseNumber } from "../lib/format";
import { activeAssets, weightSum, weightsValid, type PortfolioDraft } from "./draft";
import { AssetsStep } from "./AssetsStep";
import { PortfoliosStep } from "./PortfoliosStep";
import { OptionsStep } from "./OptionsStep";
import type { StepProps } from "./types";
import { t } from "../i18n";

export type PresetStatus = { state: "loading" } | { state: "error"; message: string; retry: () => void } | { state: "ok" };

const LEVELS: Array<{ id: PresetLevel; title: string; desc: string }> = [
  { id: "cautious", title: "Cautious", desc: "Returns like one of the weaker stretches of the past." },
  { id: "middle", title: "Middle", desc: "Returns like a typical stretch of the past." },
  { id: "hopeful", title: "Hopeful", desc: "Returns like one of the stronger stretches of the past." },
];

const QUICK_MIXES: Array<{ label: string; w: Record<string, number> }> = [
  { label: "Mostly stocks", w: { stocks: 80, bonds: 20, cash: 0 } },
  { label: "Balanced", w: { stocks: 60, bonds: 40, cash: 0 } },
  { label: "Mostly bonds and cash", w: { stocks: 20, bonds: 60, cash: 20 } },
];

const MODE_TEXT = {
  assumptions: "your own numbers",
  snapshot: "real US history",
  upload: "your uploaded file",
} as const;

/** Keys of fields that live inside the Advanced section. */
export function isAdvancedKey(k: string): boolean {
  return !(k === "presets" || /^portfolio-0-/.test(k) || k === "portfolios");
}

export function InvestStep(props: StepProps & { presetStatus: PresetStatus }) {
  const { draft, errors, show, presetStatus } = props;
  const preset = draft.dataMode === "preset";
  const [open, setOpen] = useState(!preset);
  const advancedErrors = show && Object.keys(errors).some((k) => (preset ? isAdvancedKey(k) : true));

  useEffect(() => {
    if (advancedErrors) setOpen(true);
  }, [advancedErrors]);

  return (
    <div className="step-body">
      {preset ? (
        <>
          <PresetLevels {...props} presetStatus={presetStatus} />
          <MixEditor {...props} />
        </>
      ) : (
        <Notice kind="info">
          <p>{t("The return numbers come from {source}. Change them, and the portfolios, under Advanced below. To go back to the simple ranges, choose \"Simple ranges\" there.", { source: t(MODE_TEXT[draft.dataMode as keyof typeof MODE_TEXT]) })}</p>
        </Notice>
      )}

      <details className="advanced" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="advanced">
        <summary>
          <span>{t("Advanced")}</span>
          <span className="advanced-sub">{t("Own numbers, real history, CSV upload, more mixes, fees, inflation, models")}</span>
        </summary>
        <div className="advanced-body">
          <p className="small muted">{t("The defaults are a sensible start. Change them only if you know what you need.")}</p>
          <AssetsStep {...props} />
          <section aria-labelledby="adv-portfolios">
            <h3 id="adv-portfolios">{preset ? t("Compare more mixes") : t("Portfolios")}</h3>
            <PortfoliosStep {...props} from={preset ? 1 : 0} />
          </section>
          <section aria-labelledby="adv-options">
            <h3 id="adv-options">{t("Costs, inflation, rebalancing and models")}</h3>
            <OptionsStep {...props} />
          </section>
        </div>
      </details>
    </div>
  );
}

function levelNumbers(p: PresetSet, level: PresetLevel): string {
  return p.assets.map((a) => `${a.label.toLowerCase()} ${formatPct(a.levels[level].expectedAnnualReturn, 1)}`).join(", ");
}

function PresetLevels({ draft, update, errors, show, presetStatus }: StepProps & { presetStatus: PresetStatus }) {
  const p = draft.presets;
  return (
    <fieldset className="choice-group" id="presets">
      <legend>{t("How might markets go?")}</legend>
      <p className="hint" style={{ marginTop: -4 }}>{t("Nobody knows future returns. Pick a range to see what it would mean for your plan; you can try the others after.")}</p>
      {presetStatus.state === "loading" && !p && (
        <p className="muted" role="status">{t("Loading the ranges…")}</p>
      )}
      {presetStatus.state === "error" && !p && (
        <Notice kind="error">
          <p>{t("The ranges could not be loaded:")}{" "}{presetStatus.message}</p>
          <p>{t("Try again, or enter your own numbers under Advanced.")}</p>
          <button type="button" className="btn btn-secondary" style={{ marginTop: 8 }} onClick={presetStatus.retry}>{t("Try again")}</button>
        </Notice>
      )}
      {p && (
        <>
          <div className="choices level-choices">
            {LEVELS.map((l) => (
              <label className="choice" key={l.id}>
                <input
                  type="radio"
                  name="presetLevel"
                  value={l.id}
                  checked={draft.presetLevel === l.id}
                  onChange={() => update((d) => ({ ...d, presetLevel: l.id }))}
                />
                <span>
                  <strong>{t(l.title)}</strong>
                  <span className="desc">{t(l.desc)}</span>
                  <span className="desc level-numbers">{t("Average yearly return:")}{" "}{levelNumbers(p, l.id)}.</span>
                </span>
              </label>
            ))}
          </div>
          <div className="preset-source" data-testid="preset-source">
            <p>
              <strong>{t("Where these ranges come from.")}</strong> {t(p.method)}
            </p>
            <p>{t(p.disclosure)}</p>
          </div>
        </>
      )}
      {show && errors.presets && !p && <p className="field-error">{errors.presets}</p>}
    </fieldset>
  );
}

function MixEditor({ draft, update, errors, show }: StepProps) {
  const assets = activeAssets(draft);
  const p = draft.portfolios[0];
  if (!p) return null;
  const sum = weightSum(p, assets);
  const ok = weightsValid(p, assets);
  const set = (fn: (x: PortfolioDraft) => PortfolioDraft) =>
    update((d) => ({ ...d, portfolios: d.portfolios.map((x, i) => (i === 0 ? fn(x) : x)) }));
  const isMix = (w: Record<string, number>) => assets.every((a) => (parseNumber(p.weights[a.id] ?? "0") ?? 0) === (w[a.id] ?? 0));
  const colors = ["var(--s1)", "var(--s2)", "var(--s3)"];

  return (
    <fieldset className="choice-group">
      <legend>{t("How do you split your money?")}</legend>
      <div className="quick-mixes" role="group" aria-label={t("Quick choices")}>
        {QUICK_MIXES.map((m) => (
          <button
            type="button"
            key={m.label}
            className="chip"
            aria-pressed={isMix(m.w)}
            onClick={() => set((x) => ({ ...x, weights: Object.fromEntries(assets.map((a) => [a.id, String(m.w[a.id] ?? 0)])) }))}
          >
            {t(m.label)}
            <span className="chip-sub">{assets.map((a) => m.w[a.id] ?? 0).join(" / ")}</span>
          </button>
        ))}
      </div>
      <div className="weights mix-weights">
        {assets.map((a) => (
          <Field key={a.id} id={`portfolio-0-${a.id}`} label={t(a.label)} error={show ? errors[`portfolio-0-${a.id}`] : undefined}>
            {(aria) => (
              <div className="input-affix">
                <input
                  className="input"
                  inputMode="decimal"
                  autoComplete="off"
                  {...aria}
                  aria-describedby={[aria["aria-describedby"], "portfolio-0-sum"].filter(Boolean).join(" ")}
                  value={p.weights[a.id] ?? "0"}
                  onChange={(e) => set((x) => ({ ...x, weights: { ...x.weights, [a.id]: e.target.value } }))}
                />
                <span className="affix">%</span>
              </div>
            )}
          </Field>
        ))}
      </div>
      <div className="mix-bar" aria-hidden="true">
        {assets.map((a, i) => {
          const w = Math.max(0, parseNumber(p.weights[a.id] ?? "0") ?? 0);
          return w > 0 ? <span key={a.id} style={{ width: `${Math.min(100, w)}%`, background: colors[i % 3] }} /> : null;
        })}
      </div>
      <p id="portfolio-0-sum" className={`sum-status ${ok ? "ok" : "bad"}`} aria-live="polite" data-testid="sum-0">
        <Icon name={ok ? "check" : "alert"} size={16} />
        {ok ? t("Adds up to 100%") : `Adds up to ${Math.round(sum * 100) / 100}%. It must be 100%.`}
      </p>
      {draft.portfolios.length > 1 && (
        <p className="small muted">{t(draft.portfolios.length === 2 ? "Plus {n} more mix to compare, under Advanced." : "Plus {n} more mixes to compare, under Advanced.", { n: draft.portfolios.length - 1 })}</p>
      )}
    </fieldset>
  );
}
