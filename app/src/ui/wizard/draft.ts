// The wizard edits a WizardDraft (strings, as typed). toRunRequest turns a valid draft into the
// contract's RunRequest. Validation is split into blocking errors and plausibility warnings.

import type { AssetId, ModelId, PresetLevel, PresetSet, RunRequest, TemplateId } from "../../contracts/types";
import { parseNumber } from "../lib/format";
import { cholesky } from "../lib/stats";
import { t } from "../i18n";

/** "preset" = the beginner path: cautious/middle/hopeful ranges (iteration 3, D5/D8), sent as a normal assumptions DataSource. */
export type DataMode = "preset" | "assumptions" | "snapshot" | "upload";

export interface AssetDraft {
  id: AssetId;
  label: string;
  expectedReturnPct: string;
  volatilityPct: string;
  source: string;
}

export interface PortfolioDraft {
  id: string;
  label: string;
  /** Percent strings keyed by asset id. */
  weights: Record<AssetId, string>;
}

export interface SourceAsset {
  id: AssetId;
  label: string;
}

export interface UploadInfo {
  fileName: string;
  checksumSha256: string;
  assets: SourceAsset[];
  period: { start: string; end: string };
  hasInflation: boolean;
  warnings: string[];
}

export interface WizardDraft {
  template: TemplateId;
  currency: string;
  initialAmount: string;
  monthlyContribution: string;
  /** Yearly increase of the monthly amount, in percent (e.g. "2"). "0" = constant. */
  contributionGrowthPct: string;
  horizonYears: string;
  goalAmount: string;
  dataMode: DataMode;
  assets: AssetDraft[];
  /** Off-diagonal correlations as strings; symmetric; diagonal ignored (always 1). */
  correlation: string[][];
  snapshotId: string;
  snapshotAssets: SourceAsset[];
  snapshotHasInflation: boolean;
  upload: UploadInfo | null;
  portfolios: PortfolioDraft[];
  annualFeePct: string;
  inflationAdjusted: boolean;
  inflationPct: string;
  rebalancing: "none" | "monthly" | "yearly";
  models: ModelId[];
  /** Beginner default: the models follow the data source (autoModels) instead of the user's ticks. */
  modelsAuto: boolean;
  /** Beginner path: which of the three ranges to use. */
  presetLevel: PresetLevel;
  /** Loaded beginner ranges (data.loadPresets()); null until loaded. */
  presets: PresetSet | null;
  pathCount: number;
  seed: string;
}

export const STEPS = [
  { id: "plan", title: "Your plan" },
  { id: "invest", title: "What you invest in" },
  { id: "review", title: "Review and run" },
] as const;
export type StepId = (typeof STEPS)[number]["id"];
/** Error groups: the three wizard steps plus the parts of the "Advanced" section. */
export type ErrorGroup = StepId | "assets" | "portfolios" | "options";

/** Asset ids used by the beginner ranges (PresetSet asset kinds). */
export const PRESET_ASSETS: SourceAsset[] = [
  { id: "stocks", label: "Stocks" },
  { id: "bonds", label: "Bonds" },
  { id: "cash", label: "Cash" },
];
/** Marks assumption rows that came from the beginner ranges (shown on the results page). */
export const PRESET_SOURCE_PREFIX = "RiskLens range";

/** Models picked for beginners: lognormal and Student-t, plus the bootstrap when real history is used. */
export function autoModels(mode: DataMode): ModelId[] {
  return mode === "snapshot" || mode === "upload" ? ["lognormal", "studentT", "bootstrap"] : ["lognormal", "studentT"];
}

export const MAX_PORTFOLIOS = 3;
export const MAX_ASSETS = 8;
export const PATH_COUNTS = [10_000, 25_000, 50_000, 100_000, 200_000];

/**
 * Starting rows for the assumptions table. These are round, illustrative placeholders chosen for
 * the interface, not published capital market assumptions. The UI says so and asks the user to
 * replace them with numbers they can source.
 */
export const ILLUSTRATIVE_ASSETS: AssetDraft[] = [
  { id: "equity", label: "Global equity", expectedReturnPct: "7", volatilityPct: "16", source: "" },
  { id: "bonds", label: "Government bonds", expectedReturnPct: "3.5", volatilityPct: "6", source: "" },
  { id: "cash", label: "Cash savings", expectedReturnPct: "2", volatilityPct: "1", source: "" },
];
const ILLUSTRATIVE_CORRELATION = [
  ["1", "0.1", "0"],
  ["0.1", "1", "0.2"],
  ["0", "0.2", "1"],
];

export function defaultDraft(template: TemplateId = "goal"): WizardDraft {
  return {
    template,
    currency: "EUR",
    initialAmount: "20000",
    monthlyContribution: "400",
    contributionGrowthPct: "0",
    horizonYears: "15",
    goalAmount: template === "goal" ? "150000" : "",
    dataMode: "assumptions",
    assets: ILLUSTRATIVE_ASSETS.map((a) => ({ ...a })),
    correlation: ILLUSTRATIVE_CORRELATION.map((r) => [...r]),
    snapshotId: "",
    snapshotAssets: [],
    snapshotHasInflation: false,
    upload: null,
    portfolios: [
      { id: "p1", label: "60/40", weights: { equity: "60", bonds: "40", cash: "0" } },
      { id: "p2", label: "80/20", weights: { equity: "80", bonds: "20", cash: "0" } },
      ...(template === "compare" ? [{ id: "p3", label: "All equity", weights: { equity: "100", bonds: "0", cash: "0" } }] : []),
    ],
    annualFeePct: "0.2",
    inflationAdjusted: true,
    inflationPct: "2",
    rebalancing: "yearly",
    models: ["lognormal"],
    modelsAuto: false,
    presetLevel: "middle",
    presets: null,
    pathCount: 100_000,
    seed: "",
  };
}

/** The beginner starting point: simple ranges, one mix, models chosen automatically. */
export function beginnerDraft(): WizardDraft {
  return {
    ...defaultDraft("goal"),
    dataMode: "preset",
    modelsAuto: true,
    models: autoModels("preset"),
    portfolios: [{ id: "p1", label: "Your mix", weights: { stocks: "60", bonds: "40", cash: "0" } }],
  };
}

/** Assets the portfolios can hold, given the current data mode. */
export function activeAssets(d: WizardDraft): SourceAsset[] {
  if (d.dataMode === "preset")
    return d.presets ? d.presets.assets.map((a) => ({ id: a.kind, label: a.label })) : PRESET_ASSETS;
  if (d.dataMode === "assumptions") return d.assets.map((a) => ({ id: a.id, label: a.label || a.id }));
  if (d.dataMode === "snapshot") return d.snapshotAssets;
  return d.upload?.assets ?? [];
}

export function sourceHasInflation(d: WizardDraft): boolean {
  if (d.dataMode === "snapshot") return d.snapshotHasInflation;
  if (d.dataMode === "upload") return d.upload?.hasInflation ?? false;
  return false;
}

/** The historical models (bootstrap, replay) need a snapshot or an upload. */
export function historicalAvailable(d: WizardDraft): boolean {
  return d.dataMode === "snapshot" || d.dataMode === "upload";
}
/** @deprecated use historicalAvailable */
export const bootstrapAvailable = historicalAvailable;

/** Models that need historical data. */
export const HISTORICAL_MODEL_IDS: readonly ModelId[] = ["bootstrap", "replay"];

export function weightSum(p: PortfolioDraft, assets: SourceAsset[]): number {
  return assets.reduce((s, a) => s + (parseNumber(p.weights[a.id] ?? "") ?? 0), 0);
}

export function weightsValid(p: PortfolioDraft, assets: SourceAsset[]): boolean {
  return Math.abs(weightSum(p, assets) - 100) < 0.01;
}

export type Issues = Record<string, string>;

function num(s: string): number | null {
  return parseNumber(s);
}

/** Blocking errors for one step, keyed by field id. */
export function stepErrors(d: WizardDraft, group: ErrorGroup): Issues {
  const e: Issues = {};
  const step = group;
  const inv = group === "invest" || group === "review";
  if (step === "plan" || step === "review") {
    if (!/^[A-Z]{3}$/.test(d.currency)) e.currency = t("Choose a currency.");
    const init = num(d.initialAmount);
    if (init === null) e.initialAmount = t("Enter a starting amount, or 0.");
    else if (init < 0) e.initialAmount = t("The starting amount cannot be negative.");
    const monthly = num(d.monthlyContribution);
    if (monthly === null) e.monthlyContribution = t("Enter a monthly amount, or 0.");
    if (init === 0 && monthly !== null && monthly <= 0)
      e.monthlyContribution = t("With nothing to start with, the plan needs a positive monthly contribution.");
    const h = num(d.horizonYears);
    if (h === null || !Number.isInteger(h) || h < 1 || h > 50) e.horizonYears = t("Enter a whole number of years from 1 to 50.");
    const goal = num(d.goalAmount);
    if (d.template === "goal" && (goal === null || goal <= 0)) e.goalAmount = t("Enter the amount you want to reach.");
    else if (d.goalAmount.trim() !== "" && (goal === null || goal <= 0)) e.goalAmount = t("Enter a positive amount, or leave it empty.");
  }
  if (step === "assets" || inv) {
    if (d.dataMode === "preset") {
      if (!d.presets) e.presets = t("The ranges have not loaded yet. Try again, or enter your own numbers under Advanced.");
    } else if (d.dataMode === "assumptions") {
      if (d.assets.length === 0) e.assets = t("Add at least one asset.");
      const ids = new Set<string>();
      d.assets.forEach((a, i) => {
        const key = a.label.trim().toLowerCase();
        if (!key) e[`asset-${i}-label`] = t("Give this asset a name.");
        else if (ids.has(key)) e[`asset-${i}-label`] = t("Two assets have the same name.");
        ids.add(key);
        const r = num(a.expectedReturnPct);
        if (r === null) e[`asset-${i}-return`] = t("Enter an expected yearly return in %.");
        else if (r <= -50 || r > 50) e[`asset-${i}-return`] = t("Use a value between -50% and 50%.");
        const v = num(a.volatilityPct);
        if (v === null) e[`asset-${i}-vol`] = t("Enter a yearly volatility in %.");
        else if (v < 0 || v > 100) e[`asset-${i}-vol`] = t("Use a value between 0% and 100%.");
      });
      const corr = correlationMatrix(d);
      if (!corr.ok) e.correlation = corr.error;
    } else if (d.dataMode === "snapshot") {
      if (!d.snapshotId) e.snapshot = t("Choose a data snapshot.");
    } else if (!d.upload) {
      e.upload = t("Upload a CSV file of monthly returns.");
    }
  }
  if (step === "portfolios" || inv) {
    const assets = activeAssets(d);
    if (d.portfolios.length === 0) e.portfolios = t("Add at least one portfolio.");
    const labels = new Set<string>();
    d.portfolios.forEach((p, i) => {
      if (!p.label.trim()) e[`portfolio-${i}-label`] = t("Give this portfolio a name.");
      else if (labels.has(p.label.trim().toLowerCase())) e[`portfolio-${i}-label`] = t("Two portfolios have the same name.");
      labels.add(p.label.trim().toLowerCase());
      for (const a of assets) {
        const w = num(p.weights[a.id] ?? "0");
        if (w === null || w < 0 || w > 100) e[`portfolio-${i}-${a.id}`] = t("Use 0 to 100.");
      }
      if (!weightsValid(p, assets)) {
        e[`portfolio-${i}-sum`] = t("The weights add up to {sum}. They must add up to 100%.", { sum: formatSum(weightSum(p, assets)) });
      }
    });
  }
  if (step === "options" || inv) {
    const growth = num(d.contributionGrowthPct.trim() === "" ? "0" : d.contributionGrowthPct);
    if (growth === null || growth < -50 || growth > 100)
      e.contributionGrowthPct = t("Use a yearly change between -50% and 100%, or 0 for a fixed amount.");
    const fee = num(d.annualFeePct);
    if (fee === null || fee < 0 || fee > 5) e.annualFeePct = t("Use a yearly fee between 0% and 5%.");
    if (d.inflationAdjusted && !sourceHasInflation(d) && d.dataMode !== "preset") {
      const inf = num(d.inflationPct);
      if (inf === null || inf < -5 || inf > 20) e.inflationPct = t("Use a yearly inflation rate between -5% and 20%.");
    }
    if (d.models.length === 0) e.models = t("Choose at least one model.");
    if (d.models.some((m) => HISTORICAL_MODEL_IDS.includes(m)) && !historicalAvailable(d))
      e.models = t("The historical bootstrap and the historical replay need historical data. Choose real US history or upload a CSV under Advanced.");
    if (d.seed.trim() !== "" && !/^\d{1,20}$/.test(d.seed.trim())) e.seed = t("A seed is a whole number (digits only), or leave it empty.");
  }
  return e;
}

function formatSum(n: number): string {
  return `${Math.round(n * 100) / 100}%`;
}

/** Plausibility warnings (non-blocking), keyed by field id. */
export function stepWarnings(d: WizardDraft, group: ErrorGroup): Issues {
  const w: Issues = {};
  const step = group;
  const inv = group === "invest" || group === "review";
  if (step === "assets" || inv) {
    if (d.dataMode === "assumptions") {
      d.assets.forEach((a, i) => {
        const r = num(a.expectedReturnPct);
        const v = num(a.volatilityPct);
        if (r !== null && r > 12)
          w[`asset-${i}-return`] = t("Above 12% a year is high for a broad asset class over long periods. Check your source.");
        else if (r !== null && r < 0) w[`asset-${i}-return`] = t("A negative expected return means the asset is expected to lose value.");
        if (v !== null && v > 35) w[`asset-${i}-vol`] = t("Above 35% a year is very volatile for a broad asset class.");
        else if (v !== null && r !== null && v < 2 && r > 4)
          w[`asset-${i}-vol`] = t("A high return with almost no volatility is rare. Check both numbers.");
      });
    }
    if (d.dataMode === "upload" && d.upload) d.upload.warnings.forEach((msg, i) => (w[`upload-${i}`] = msg));
  }
  if (step === "plan" || step === "review") {
    const goal = num(d.goalAmount);
    const init = num(d.initialAmount) ?? 0;
    const monthly = num(d.monthlyContribution) ?? 0;
    const h = num(d.horizonYears) ?? 0;
    if (goal !== null && goal > 0 && goal <= init + Math.max(monthly, 0) * 12 * h)
      w.goalAmount = t("The goal is no more than what you put in. Most paths may reach it even with low returns.");
  }
  if (step === "options" || inv) {
    const growth = num(d.contributionGrowthPct);
    if (growth !== null && growth > 10)
      w.contributionGrowthPct = t("Above 10% a year, the monthly amount doubles in under 8 years. Check that this is what you mean.");
  }
  return w;
}

export function correlationMatrix(d: WizardDraft): { ok: true; matrix: number[][] } | { ok: false; error: string } {
  const n = d.assets.length;
  const m: number[][] = [];
  for (let i = 0; i < n; i++) {
    m.push([]);
    for (let j = 0; j < n; j++) {
      if (i === j) {
        m[i]!.push(1);
        continue;
      }
      const v = num(d.correlation[i]?.[j] ?? "0");
      if (v === null || v < -1 || v > 1) return { ok: false, error: t("Each correlation must be a number from -1 to 1.") };
      m[i]!.push(v);
    }
  }
  if (n > 0 && !cholesky(m))
    return {
      ok: false,
      error:
        t("These correlations cannot all be true at the same time. Move the most extreme values closer to 0."),
    };
  return { ok: true, matrix: m };
}

export function allErrors(d: WizardDraft): Issues {
  return stepErrors(d, "review");
}

/** Builds the contract request. Call only when allErrors(d) is empty. */
export function toRunRequest(d: WizardDraft): RunRequest {
  const assets = activeAssets(d);
  const pct = (s: string) => (parseNumber(s) ?? 0) / 100;
  const goal = parseNumber(d.goalAmount);
  const growth = parseNumber(d.contributionGrowthPct) ?? 0;
  const data: RunRequest["data"] =
    d.dataMode === "preset"
      ? presetDataSource(d.presets!, d.presetLevel)
      : d.dataMode === "assumptions"
      ? {
          kind: "assumptions",
          assets: d.assets.map((a) => ({
            id: a.id,
            label: a.label.trim(),
            expectedAnnualReturn: pct(a.expectedReturnPct),
            annualVolatility: pct(a.volatilityPct),
            ...(a.source.trim() ? { source: a.source.trim() } : {}),
          })),
          correlation: (correlationMatrix(d) as { ok: true; matrix: number[][] }).matrix,
        }
      : d.dataMode === "snapshot"
        ? { kind: "snapshot", snapshotId: d.snapshotId }
        : { kind: "upload", fileName: d.upload!.fileName, checksumSha256: d.upload!.checksumSha256 };
  const portfolios = d.portfolios.map((p) => {
    const weights: Record<string, number> = {};
    const raw = assets.map((a) => pct(p.weights[a.id] ?? "0"));
    const sum = raw.reduce((s, v) => s + v, 0);
    // Remove floating-point drift so the engine's ±1e-6 check passes.
    assets.forEach((a, i) => (weights[a.id] = sum > 0 ? raw[i]! / sum : 0));
    return { id: p.id, label: p.label.trim(), weights };
  });
  const usesFixedInflation = d.inflationAdjusted && !sourceHasInflation(d);
  // The simple ranges are already after inflation (PresetSet.basis "real"): results in today's
  // money, and no second deflation (inflationAnnual 0).
  const preset = d.dataMode === "preset";
  return {
    template: d.template,
    currency: d.currency,
    horizonYears: parseNumber(d.horizonYears) ?? 0,
    initialAmount: parseNumber(d.initialAmount) ?? 0,
    monthlyContribution: parseNumber(d.monthlyContribution) ?? 0,
    ...(growth !== 0 ? { contributionGrowth: growth / 100 } : {}),
    ...(goal !== null && goal > 0 ? { goalAmount: goal } : {}),
    inflationAdjusted: preset ? true : d.inflationAdjusted,
    ...(preset ? { inflationAnnual: 0 } : usesFixedInflation ? { inflationAnnual: pct(d.inflationPct) } : {}),
    annualFee: pct(d.annualFeePct),
    rebalancing: d.rebalancing,
    portfolios,
    models: d.models,
    pathCount: d.pathCount,
    ...(d.seed.trim() ? { seed: d.seed.trim() } : {}),
    data,
  };
}

function pctString(x: number): string {
  return String(Math.round(x * 100 * 10000) / 10000);
}

/** Beginner ranges -> a normal assumptions DataSource (no new data type, ITERATION_3_PLAN). */
export function presetDataSource(p: PresetSet, level: PresetLevel): Extract<RunRequest["data"], { kind: "assumptions" }> {
  return {
    kind: "assumptions",
    assets: p.assets.map((a) => ({
      id: a.kind,
      label: a.label,
      expectedAnnualReturn: a.levels[level].expectedAnnualReturn,
      annualVolatility: a.levels[level].annualVolatility,
      source: `${PRESET_SOURCE_PREFIX}: ${level}, derived from data snapshot ${p.snapshotId}`,
    })),
    correlation: p.correlation.map((row) => [...row]),
  };
}

/** Rebuilds a draft from a saved request (snapshot/upload asset lists are filled in by the caller). */
export function fromRunRequest(r: RunRequest): WizardDraft {
  const base = defaultDraft(r.template);
  const draft: WizardDraft = {
    ...base,
    template: r.template,
    currency: r.currency,
    initialAmount: String(r.initialAmount),
    monthlyContribution: String(r.monthlyContribution),
    contributionGrowthPct: r.contributionGrowth ? pctString(r.contributionGrowth) : "0",
    horizonYears: String(r.horizonYears),
    goalAmount: r.goalAmount !== undefined ? String(r.goalAmount) : "",
    annualFeePct: pctString(r.annualFee),
    inflationAdjusted: r.inflationAdjusted,
    inflationPct: r.inflationAnnual !== undefined ? pctString(r.inflationAnnual) : base.inflationPct,
    rebalancing: r.rebalancing,
    models: [...r.models],
    pathCount: r.pathCount,
    seed: r.seed ?? "",
    portfolios: r.portfolios.map((p) => ({
      id: p.id,
      label: p.label,
      weights: Object.fromEntries(Object.entries(p.weights).map(([k, v]) => [k, pctString(v)])),
    })),
    dataMode: r.data.kind,
  };
  if (r.data.kind === "assumptions") {
    draft.assets = r.data.assets.map((a) => ({
      id: a.id,
      label: a.label,
      expectedReturnPct: pctString(a.expectedAnnualReturn),
      volatilityPct: pctString(a.annualVolatility),
      source: a.source ?? "",
    }));
    draft.correlation = r.data.correlation.map((row) => row.map((v) => String(v)));
  } else if (r.data.kind === "snapshot") {
    draft.snapshotId = r.data.snapshotId;
  }
  return draft;
}

/** Makes a stable asset id from a label, unique within `taken`. */
export function assetIdFor(label: string, taken: Set<string>): string {
  const base =
    label
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "") || "asset";
  let id = base;
  let n = 2;
  while (taken.has(id)) id = `${base}_${n++}`;
  return id;
}
