import { parseNumber } from "../lib/format";
import { activeAssets, assetIdFor, autoModels, HISTORICAL_MODEL_IDS, historicalAvailable, type AssetDraft, type WizardDraft } from "./draft";

/**
 * Keeps portfolios and models consistent with the active asset list and data mode:
 * every portfolio has one weight per active asset (missing → "0", removed assets dropped);
 * a portfolio whose weights no longer match any asset puts 100% in the first one;
 * the historical models (bootstrap, replay) are dropped when there is no historical data;
 * with "choose models automatically" on, the models follow the data source (autoModels).
 */
export function reconcile(d: WizardDraft): WizardDraft {
  const assets = activeAssets(d);
  const portfolios = d.portfolios.map((p) => {
    const weights: Record<string, string> = {};
    let any = false;
    for (const a of assets) {
      const w = p.weights[a.id];
      weights[a.id] = w ?? "0";
      if (w !== undefined) any = true;
    }
    if (!any && assets.length > 0) {
      // A new asset list (e.g. switching to a snapshot): carry the shares over by position, so a
      // "60/40" portfolio stays 60/40 across the first two assets. Overflow goes to the last asset.
      const old = Object.values(p.weights);
      assets.forEach((a, i) => (weights[a.id] = old[i] ?? "0"));
      const extra = old.slice(assets.length).reduce((s, v) => s + (parseNumber(v) ?? 0), 0);
      if (extra > 0) {
        const last = assets[assets.length - 1]!.id;
        weights[last] = String((parseNumber(weights[last] ?? "") ?? 0) + extra);
      }
      if (old.length === 0) weights[assets[0]!.id] = "100";
    }
    return { ...p, weights };
  });
  if (d.modelsAuto) return { ...d, portfolios, models: autoModels(d.dataMode) };
  const models = historicalAvailable(d) ? d.models : d.models.filter((m) => !HISTORICAL_MODEL_IDS.includes(m));
  return { ...d, portfolios, models: models.length ? models : ["lognormal"] };
}

export function addAsset(d: WizardDraft): WizardDraft {
  const taken = new Set(d.assets.map((a) => a.id));
  const label = `Asset ${d.assets.length + 1}`;
  const asset: AssetDraft = { id: assetIdFor(label, taken), label, expectedReturnPct: "", volatilityPct: "", source: "" };
  const n = d.assets.length;
  const correlation = d.correlation.slice(0, n).map((row) => [...row.slice(0, n), "0"]);
  correlation.push([...new Array<string>(n).fill("0"), "1"]);
  return reconcile({ ...d, assets: [...d.assets, asset], correlation });
}

export function removeAsset(d: WizardDraft, index: number): WizardDraft {
  const assets = d.assets.filter((_, i) => i !== index);
  const correlation = d.correlation.filter((_, i) => i !== index).map((row) => row.filter((_, j) => j !== index));
  return reconcile({ ...d, assets, correlation });
}

export function setCorrelation(d: WizardDraft, i: number, j: number, value: string): WizardDraft {
  const correlation = d.correlation.map((row) => [...row]);
  if (correlation[i]) correlation[i]![j] = value;
  if (correlation[j]) correlation[j]![i] = value;
  return { ...d, correlation };
}
