import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppState } from "../state/AppState";
import { data, simulation } from "../services";
import { navigate } from "../router";
import { Icon, Notice } from "../components/common";
import { formatInt, formatMoney, parseNumber, formatPct } from "../lib/format";
import { MODEL_NAMES } from "../lib/wording";
import { activeAssets, STEPS, stepErrors, stepWarnings, toRunRequest, type StepId, type WizardDraft } from "../wizard/draft";
import { reconcile } from "../wizard/reconcile";
import { PlanStep } from "../wizard/PlanStep";
import { InvestStep, type PresetStatus } from "../wizard/InvestStep";
import type { StepProps } from "../wizard/types";
import { getLang, t } from "../i18n";

const INTROS: Record<StepId, string> = {
  plan: "Start with the money: what you have now, what you add each month, for how long, and what you are aiming for.",
  invest: "Choose how markets might go and how you split your money. The rest has sensible defaults.",
  review: "Check the plan. The simulation runs in this browser tab; nothing is sent anywhere.",
};

const PLAN_KEYS = new Set(["currency", "initialAmount", "monthlyContribution", "horizonYears", "goalAmount"]);

/** The wizard step that holds a field, for the error summary links. */
export function stepOf(key: string): StepId {
  return PLAN_KEYS.has(key) ? "plan" : "invest";
}

/** Loads the beginner ranges once and keeps them in the draft. */
function usePresets(draft: WizardDraft, setDraft: ReturnType<typeof useAppState>["setDraft"]): PresetStatus {
  const [status, setStatus] = useState<PresetStatus>({ state: draft.presets ? "ok" : "loading" });
  const [attempt, setAttempt] = useState(0);
  const loaded = !!draft.presets;
  useEffect(() => {
    if (loaded) return;
    let live = true;
    setStatus({ state: "loading" });
    data
      .loadPresets()
      .then((p) => {
        if (!live) return;
        setDraft((d) => reconcile({ ...d, presets: p }));
        setStatus({ state: "ok" });
      })
      .catch((e: unknown) => {
        if (!live) return;
        setStatus({ state: "error", message: e instanceof Error ? e.message : String(e), retry: () => setAttempt((a) => a + 1) });
      });
    return () => {
      live = false;
    };
  }, [loaded, attempt, setDraft]);
  return status;
}

export function Wizard() {
  const { draft, setDraft, startRun } = useAppState();
  const [step, setStep] = useState<StepId>("plan");
  const [attempted, setAttempted] = useState<Set<StepId>>(new Set());
  const [visited, setVisited] = useState<Set<StepId>>(new Set(["plan"]));
  const headingRef = useRef<HTMLHeadingElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const prevStep = useRef<StepId>("plan");
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);

  const presetStatus = usePresets(draft, setDraft);
  const update = useCallback((fn: (d: WizardDraft) => WizardDraft) => setDraft((d) => fn(d)), [setDraft]);

  const index = STEPS.findIndex((s) => s.id === step);
  const errors = useMemo(() => stepErrors(draft, step), [draft, step]);
  const warnings = useMemo(() => stepWarnings(draft, step), [draft, step]);
  const show = attempted.has(step);
  const errorList = Object.entries(errors);

  useEffect(() => {
    if (prevStep.current === step) return;
    prevStep.current = step;
    headingRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (!pendingFocus) return;
    const el = document.getElementById(pendingFocus);
    if (el) {
      // Fields inside the folded "Advanced" section: open it first.
      const fold = el.closest("details");
      if (fold && !fold.open) fold.open = true;
      el.focus();
      el.scrollIntoView({ block: "center" });
    }
    setPendingFocus(null);
  }, [pendingFocus, step]);

  const go = (target: StepId) => {
    setStep(target);
    setVisited((v) => new Set(v).add(target));
  };

  const next = () => {
    if (Object.keys(errors).length > 0) {
      setAttempted((a) => new Set(a).add(step));
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    const n = STEPS[index + 1];
    if (n) go(n.id);
  };

  const props: StepProps = { draft, update, errors, warnings, show };
  const stepHasErrors = (id: StepId) => attempted.has(id) && Object.keys(stepErrors(draft, id)).length > 0;

  return (
    <div className="page">
      <div className="wrap">
        <div className="page-head">
          <h1>{t("Plan a simulation")}</h1>
        </div>
        <div className="wizard">
          <nav className="stepper" aria-label={t("Steps")}>
            <ol>
              {STEPS.map((s, i) => (
                <li key={s.id}>
                  <button
                    type="button"
                    aria-current={s.id === step ? "step" : undefined}
                    className={[visited.has(s.id) && s.id !== step && i < index ? "done" : "", stepHasErrors(s.id) ? "has-error" : ""].join(" ")}
                    onClick={() => go(s.id)}
                  >
                    {t(s.title)}
                    {stepHasErrors(s.id) && <span className="visually-hidden">{" "}{t("(has errors)")}</span>}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <div className="step-panel">
            <h2 ref={headingRef} tabIndex={-1} style={{ outline: "none" }}>
              <span className="visually-hidden">{t("Step {n} of {total}:", { n: index + 1, total: STEPS.length })}{" "}</span>
              {t(STEPS[index]!.title)}
            </h2>
            <p className="step-intro">{t(INTROS[step])}</p>

            {show && errorList.length > 0 && (
              <div className="error-summary" ref={summaryRef} tabIndex={-1} role="alert" style={{ marginBottom: 24 }}>
                <h3>
                  {errorList.length === 1 ? t("One thing to fix before you continue") : `${errorList.length} things to fix before you continue`}
                </h3>
                <ul>
                  {errorList.map(([k, msg]) => (
                    <li key={k}>
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ border: 0, background: "none", padding: 0, font: "inherit", color: "inherit", textDecoration: "underline", cursor: "pointer", textAlign: "left" }}
                        onClick={() => {
                          const target = stepOf(k);
                          if (target !== step) go(target);
                          setPendingFocus(focusTarget(k, draft));
                        }}
                      >
                        {msg}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {step === "plan" && <PlanStep {...props} />}
            {step === "invest" && <InvestStep {...props} presetStatus={presetStatus} />}
            {step === "review" && <Review draft={draft} onEdit={go} onRun={(r) => { startRun(r); navigate("results"); }} />}

            {step !== "review" && (
              <div className="step-nav">
                <button type="button" className="btn btn-secondary" onClick={() => index > 0 && go(STEPS[index - 1]!.id)} disabled={index === 0}>{t("Back")}</button>
                <button type="button" className="btn btn-primary" onClick={next}>{t("Continue to {step}", { step: t(STEPS[index + 1]!.title).toLocaleLowerCase(getLang() === "tr" ? "tr-TR" : "en-US") })}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The element to focus for an error key: a weight sum points at the portfolio's first weight. */
function focusTarget(k: string, draft: WizardDraft): string {
  const m = /^portfolio-(\d+)-sum$/.exec(k);
  if (!m) return k;
  const first = activeAssets(draft)[0];
  return first ? `portfolio-${m[1]}-${first.id}` : k;
}

const LEVEL_TITLES = { cautious: "Cautious", middle: "Middle", hopeful: "Hopeful" } as const;

function Review({ draft, onEdit, onRun }: { draft: WizardDraft; onEdit: (s: StepId) => void; onRun: (r: ReturnType<typeof toRunRequest>) => void }) {
  const errors = stepErrors(draft, "review");
  const errorList = Object.entries(errors);
  const request = errorList.length === 0 ? toRunRequest(draft) : null;
  const engineErrors = request ? simulation.validate(request) : [];
  const assets = activeAssets(draft);
  const goal = parseNumber(draft.goalAmount);
  const money = (s: string) => formatMoney(parseNumber(s) ?? 0, draft.currency);
  const dataText =
    draft.dataMode === "preset"
      ? t("{level} range, with returns in today's money: {method}. {disclosure}", {
          level: t(LEVEL_TITLES[draft.presetLevel]),
          method: t(draft.presets?.method ?? "historical market data"),
          disclosure: t(draft.presets?.disclosure ?? "Based on US history only; other markets differ."),
        })
      : draft.dataMode === "assumptions"
        ? t("Your own numbers for {assets}", { assets: assets.map((a) => t(a.label)).join(", ") })
        : draft.dataMode === "snapshot"
          ? t("Real US history, data snapshot {id}", { id: draft.snapshotId || t("(none chosen)") })
          : t("Uploaded file {name}", { name: draft.upload?.fileName ?? t("(none)") });
  const mixText = (p: WizardDraft["portfolios"][number]) =>
    assets
      .filter((a) => (parseNumber(p.weights[a.id] ?? "0") ?? 0) !== 0)
      .map((a) => `${formatPct((parseNumber(p.weights[a.id] ?? "0") ?? 0) / 100, 0)} ${t(a.label).toLocaleLowerCase(getLang() === "tr" ? "tr-TR" : "en-US")}`)
      .join(", ");

  return (
    <div className="step-body">
      {errorList.length > 0 && (
        <div className="error-summary" role="alert">
          <h3>{t("Some inputs need attention before the simulation can run")}</h3>
          <ul>
            {errorList.map(([k, msg]) => (
              <li key={k}>
                <button
                  type="button"
                  style={{ border: 0, background: "none", padding: 0, font: "inherit", color: "inherit", textDecoration: "underline", cursor: "pointer", textAlign: "left" }}
                  onClick={() => onEdit(stepOf(k))}
                >
                  {msg}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {engineErrors.length > 0 && (
        <Notice kind="error">
          <p>{t("The simulation rejected these inputs:")}</p>
          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
            {engineErrors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Notice>
      )}
      <dl className="review-list">
        <dt>{t("Start with")}</dt>
        <dd>{money(draft.initialAmount)}</dd>
        <dt>{t("Each month")}</dt>
        <dd>
          {money(draft.monthlyContribution)}
          {(parseNumber(draft.contributionGrowthPct) ?? 0) !== 0 ? t(", rising {pct} a year", { pct: formatPct((parseNumber(draft.contributionGrowthPct) ?? 0) / 100, 1) }) : ""}
        </dd>
        <dt>{t("For")}</dt>
        <dd>{t("{n} years", { n: draft.horizonYears })}</dd>
        <dt>{t("Goal")}</dt>
        <dd>{goal ? `${formatMoney(goal, draft.currency)}${draft.inflationAdjusted ? t(" in today's money") : ""}` : t("None")}</dd>
        <dt>{t("Markets")}</dt>
        <dd>{dataText}</dd>
        <dt>{draft.portfolios.length > 1 ? t("Mixes") : t("Your mix")}</dt>
        <dd>
          {draft.portfolios.length > 1 ? draft.portfolios.map((p) => `${p.label}: ${mixText(p)}`).join("; ") : mixText(draft.portfolios[0]!)}
        </dd>
      </dl>
      <details className="review-more">
        <summary>{t("Advanced settings used")}</summary>
        <dl className="review-list">
          <dt>{t("Fees")}</dt>
          <dd>{t("{pct} a year", { pct: formatPct((parseNumber(draft.annualFeePct) ?? 0) / 100, 2) })}</dd>
          <dt>{t("Inflation")}</dt>
          <dd>{draft.inflationAdjusted ? t("Taken out (results in today's money)") : t("Not taken out")}</dd>
          <dt>{t("Rebalancing")}</dt>
          <dd>{draft.rebalancing === "none" ? t("Never") : draft.rebalancing === "yearly" ? t("Once a year") : t("Every month")}</dd>
          <dt>{t("Models")}</dt>
          <dd>
            {draft.modelsAuto ? t("Chosen for you: ") : ""}
            {draft.models.map((m) => t(MODEL_NAMES[m])).join(", ")}
          </dd>
          <dt>{t("Simulated futures")}</dt>
          <dd>{t("{n} per mix and model", { n: formatInt(draft.pathCount) })}</dd>
        </dl>
      </details>
      <div className="step-nav">
        <button type="button" className="btn btn-secondary" onClick={() => onEdit("invest")}>{t("Back")}</button>
        <button
          type="button"
          className="btn btn-primary btn-lg"
          disabled={!request || engineErrors.length > 0}
          onClick={() => request && onRun(request)}
        >
          <Icon name="check" />{" "}{t("Run the simulation")}</button>
      </div>
    </div>
  );
}
