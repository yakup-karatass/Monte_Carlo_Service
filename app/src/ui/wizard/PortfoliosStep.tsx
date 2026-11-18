import { Field, Icon } from "../components/common";
import { parseNumber } from "../lib/format";
import { activeAssets, MAX_PORTFOLIOS, weightSum, weightsValid, type PortfolioDraft, type SourceAsset } from "./draft";
import type { StepProps } from "./types";
import { t } from "../i18n";

function roundPct(x: number): string {
  return String(Math.round(x * 100) / 100);
}

/** Scales weights so they add up to 100% (equal split if all are zero). */
export function normaliseWeights(p: PortfolioDraft, assets: SourceAsset[]): PortfolioDraft {
  const vals = assets.map((a) => Math.max(0, parseNumber(p.weights[a.id] ?? "") ?? 0));
  const sum = vals.reduce((s, v) => s + v, 0);
  const scaled = sum > 0 ? vals.map((v) => (v / sum) * 100) : vals.map(() => 100 / Math.max(1, assets.length));
  const rounded = scaled.map((v) => Math.round(v * 100) / 100);
  // Put the rounding remainder on the largest weight so the total is exactly 100.
  const diff = Math.round((100 - rounded.reduce((s, v) => s + v, 0)) * 100) / 100;
  const maxIdx = rounded.indexOf(Math.max(...rounded));
  if (maxIdx >= 0) rounded[maxIdx] = Math.round((rounded[maxIdx]! + diff) * 100) / 100;
  const weights: Record<string, string> = {};
  assets.forEach((a, i) => (weights[a.id] = roundPct(rounded[i]!)));
  return { ...p, weights };
}

/** `from` = 1 skips the first portfolio (edited by the beginner mix editor) and offers more mixes to compare. */
export function PortfoliosStep({ draft, update, errors, show, from = 0 }: StepProps & { from?: number }) {
  const assets = activeAssets(draft);
  const err = (k: string) => (show ? errors[k] : undefined);
  const series = ["var(--s1)", "var(--s2)", "var(--s3)"];

  const setPortfolio = (i: number, fn: (p: PortfolioDraft) => PortfolioDraft) =>
    update((d) => ({ ...d, portfolios: d.portfolios.map((p, j) => (j === i ? fn(p) : p)) }));

  const addPortfolio = () =>
    update((d) => {
      const used = new Set(d.portfolios.map((p) => p.id));
      let n = 1;
      while (used.has(`p${n}`)) n++;
      const weights: Record<string, string> = {};
      const list = activeAssets(d);
      list.forEach((a, i) => (weights[a.id] = i === 0 ? "100" : "0"));
      return { ...d, portfolios: [...d.portfolios, { id: `p${n}`, label: `Portfolio ${d.portfolios.length + 1}`, weights }] };
    });

  if (assets.length === 0)
    return (
      <div className="step-body">
        <p>{t("Choose or enter assets in the previous step first. Portfolios are built from those assets.")}</p>
      </div>
    );

  return (
    <div className="step-body">
      {draft.portfolios.map((p, i) => {
        if (i < from) return null;
        const sum = weightSum(p, assets);
        const ok = weightsValid(p, assets);
        return (
          <section className="editor" key={p.id} aria-labelledby={`portfolio-${i}-title`}>
            <div className="editor-head">
              <h3 id={`portfolio-${i}-title`}>
                <span className="series-dot" style={{ background: series[i] }} aria-hidden="true" />
                {p.label || `Portfolio ${i + 1}`}
              </h3>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={draft.portfolios.length <= 1}
                onClick={() => update((d) => ({ ...d, portfolios: d.portfolios.filter((_, j) => j !== i) }))}
                aria-label={`Remove ${p.label || `portfolio ${i + 1}`}`}
              >
                <Icon name="trash" />{" "}{t("Remove")}</button>
            </div>
            <div style={{ maxWidth: 360, marginBottom: 16 }}>
              <Field id={`portfolio-${i}-label`} label={t("Name")} error={err(`portfolio-${i}-label`)}>
                {(aria) => (
                  <input className="input" autoComplete="off" {...aria} value={p.label} onChange={(e) => setPortfolio(i, (x) => ({ ...x, label: e.target.value }))} />
                )}
              </Field>
            </div>
            <fieldset className="choice-group">
              <legend>{t("Share of each asset")}</legend>
              <div className="weights">
                {assets.map((a) => (
                  <Field key={a.id} id={`portfolio-${i}-${a.id}`} label={t(a.label)} error={err(`portfolio-${i}-${a.id}`)}>
                    {(aria) => (
                      <div className="input-affix">
                        <input
                          className="input"
                          inputMode="decimal"
                          autoComplete="off"
                          {...aria}
                          aria-describedby={[aria["aria-describedby"], `portfolio-${i}-sum`].filter(Boolean).join(" ")}
                          value={p.weights[a.id] ?? "0"}
                          onChange={(e) => setPortfolio(i, (x) => ({ ...x, weights: { ...x.weights, [a.id]: e.target.value } }))}
                        />
                        <span className="affix">%</span>
                      </div>
                    )}
                  </Field>
                ))}
              </div>
            </fieldset>
            <div className="weight-total">
              <div className={`sum-meter${sum > 100.005 ? " over" : ""}`} aria-hidden="true">
                <span style={{ width: `${Math.min(100, Math.max(0, sum))}%` }} />
              </div>
              <span id={`portfolio-${i}-sum`} className={`sum-status ${ok ? "ok" : "bad"}`} aria-live="polite" data-testid={`sum-${i}`}>
                <Icon name={ok ? "check" : "alert"} size={16} />
                {ok ? t("Adds up to 100%") : `Adds up to ${Math.round(sum * 100) / 100}%. It must be 100%.`}
              </span>
              {!ok && (
                <button type="button" className="btn btn-ghost" onClick={() => setPortfolio(i, (x) => normaliseWeights(x, assets))}>{t("Scale to 100%")}</button>
              )}
            </div>
            {show && errors[`portfolio-${i}-sum`] && (
              <p className="visually-hidden" role="alert">
                {errors[`portfolio-${i}-sum`]}
              </p>
            )}
          </section>
        );
      })}
      <div className="btn-row">
        <button type="button" className="btn btn-secondary" onClick={addPortfolio} disabled={draft.portfolios.length >= MAX_PORTFOLIOS}>
          <Icon name="plus" /> {from > 0 ? t("Add a mix to compare") : t("Add a portfolio")}
        </button>
        <span className="small muted">{t("Up to")}{" "}{MAX_PORTFOLIOS} {from > 0 ? t("mixes, shown side by side in the results") : "portfolios"}.</span>
      </div>
    </div>
  );
}
