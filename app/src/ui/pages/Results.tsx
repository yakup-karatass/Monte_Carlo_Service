import { useEffect, useMemo, useState } from "react";
import type { MetricSet, ModelId, RunRequest, RunResult } from "../../contracts/types";
import { useAppState } from "../state/AppState";
import { href, navigate } from "../router";
import { Disclaimer, Icon, Notice, Term } from "../components/common";
import { formatInt, formatMoney, formatPct } from "../lib/format";
import {
  cvarText,
  drawdownText,
  goalHeadline,
  INTERVAL_SCOPE,
  lossHeadline,
  MODEL_NAMES,
  rangeText,
  stressHeadline,
  worstFiveText,
} from "../lib/wording";
import { figureExplanations, INTERVAL_PLAIN, PAST_PERIODS, SIMULATED, STRESS_TEST_PLAIN } from "../lib/explain";
import { Guide, LineKey } from "../results/Explain";
import { FanChart } from "../charts/FanChart";
import { Histogram } from "../charts/Histogram";
import { Futures } from "../charts/Futures";
import { Compare } from "../results/Compare";
import { ModelAgreement } from "../results/ModelAgreement";
import { AssumptionsCard } from "../results/AssumptionsCard";
import { SaveScenario } from "../results/SaveScenario";
import { LeversPanel } from "../results/Levers";

export const SERIES = ["var(--s1)", "var(--s2)", "var(--s3)"];

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ id: T; label: string; color?: string }>; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
      <span className="control-label" aria-hidden="true">
        {label}
      </span>
      <div className="segmented">
        {options.map((o) => (
          <button type="button" key={o.id} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
            {o.color && <span className="series-dot" style={{ background: o.color, margin: 0 }} aria-hidden="true" />}
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Results() {
  const { run, cancelRun } = useAppState();
  const request = run.request;
  const result = run.result;

  if (!request) {
    return (
      <div className="page">
        <div className="wrap">
          <div className="page-head">
            <h1>Results</h1>
            <Disclaimer />
          </div>
          <div className="empty">
            <p>There is no simulation yet. Describe a plan and run it, or open one of your saved scenarios.</p>
            <div className="btn-row">
              <a className="btn btn-primary" href={href("plan")}>
                Plan a simulation
              </a>
              <a className="btn btn-secondary" href={href("saved")}>
                Open saved scenarios
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }
  return <ResultsView request={request} result={result} phase={run.phase} error={run.error} onCancel={cancelRun} />;
}

interface ViewProps {
  request: RunRequest;
  result: RunResult | null;
  phase: ReturnType<typeof useAppState>["run"]["phase"];
  error: string | null;
  onCancel: () => void;
}

export function ResultsView({ request, result, phase, error, onCancel }: ViewProps) {
  const [portfolioId, setPortfolioId] = useState(request.portfolios[0]!.id);
  const [model, setModel] = useState<ModelId>(request.models[0]!);
  const [showPaths, setShowPaths] = useState(false);

  useEffect(() => {
    setPortfolioId(request.portfolios[0]!.id);
    setModel(request.models[0]!);
  }, [request]);

  const portfolio = request.portfolios.find((p) => p.id === portfolioId) ?? request.portfolios[0]!;
  const metrics: MetricSet | undefined = result?.perPortfolio[portfolio.id]?.[model];
  const hasData = !!result && result.pathsDone > 0 && !!metrics && metrics.yearlyBands.length > 0;
  const running = phase === "running";
  const interim = running || result?.status === "interim";
  const goal = request.goalAmount;
  const currency = request.currency;
  const pct = result ? result.pathsDone / Math.max(1, result.pathsTotal) : 0;
  // Historical replay: overlapping past windows, shown as a stress test (methodology §3.4).
  const stress = !!metrics?.isStressTest;
  const unit = stress ? PAST_PERIODS : SIMULATED;
  const explain = figureExplanations(unit);

  const headline = useMemo(() => {
    if (!metrics || !result) return null;
    if (metrics.isStressTest) {
      const windows = metrics.windows ?? 0;
      return goal !== undefined && metrics.goalProbability
        ? stressHeadline(metrics.goalProbability, windows, "goal", goal, currency, request.horizonYears)
        : stressHeadline(metrics.lossProbability, windows, "loss", result.totalContributed, currency, request.horizonYears);
    }
    if (goal !== undefined && metrics.goalProbability)
      return goalHeadline(metrics.goalProbability, goal, currency, request.horizonYears, interim);
    return lossHeadline(metrics.lossProbability, result.totalContributed, currency, request.horizonYears, interim);
  }, [metrics, result, goal, currency, request.horizonYears, interim]);

  return (
    <div className="page">
      <div className="wrap">
        <div className="page-head" style={{ marginBottom: 20 }}>
          <h1>Results</h1>
          <Disclaimer />
        </div>

        {phase === "error" && (
          <Notice kind="error">
            <p>The simulation stopped with an error: {error}</p>
            <p>
              <a href={href("plan")}>Go back to the planner</a> to check the inputs.
            </p>
          </Notice>
        )}
        {phase === "cancelled" && (
          <Notice kind="warn">
            <p>
              {result && result.pathsDone > 0
                ? `You stopped the run after ${formatInt(result.pathsDone)} of ${formatInt(result.pathsTotal)} paths. The numbers below use those paths only, so their ranges are wider.`
                : "You stopped the run before any results came in."}
            </p>
          </Notice>
        )}
        {result?.warnings.slice(0, 1).map((w) => (
          <div style={{ marginTop: 12 }} key={w}>
            <Notice kind="warn">
              <p>{w}</p>
            </Notice>
          </div>
        ))}

        {(request.portfolios.length > 1 || request.models.length > 1) && (
          <div className="controls" style={{ marginTop: 24 }}>
            {request.portfolios.length > 1 && (
              <Segmented
                label="Portfolio"
                value={portfolio.id}
                options={request.portfolios.map((p, i) => ({ id: p.id, label: p.label, color: SERIES[i] }))}
                onChange={setPortfolioId}
              />
            )}
            {request.models.length > 1 && (
              <Segmented label="Model" value={model} options={request.models.map((m) => ({ id: m, label: m === "replay" ? `${MODEL_NAMES[m]} (stress test)` : MODEL_NAMES[m] }))} onChange={setModel} />
            )}
          </div>
        )}

        <section className="results-top" aria-labelledby="headline" style={{ marginTop: 24 }}>
          <div>
            {result && (
              <span className={interim ? "interim-badge" : "final-badge"}>
                {interim ? "Interim result, still running" : result.status === "cancelled" ? "Partial result" : "Final result"}
              </span>
            )}
            {headline && hasData ? (
              <>
                <h2 id="headline" className="headline" data-testid="headline">
                  <span className="figure">{headline.figure}</span>
                  <span className="sentence">{headline.sentence}</span>
                </h2>
                <div className="headline-sub">
                  <p>
                    {headline.interval} {portfolio.label}, {MODEL_NAMES[model].toLowerCase()}.
                  </p>
                  <p className="small muted">{stress ? STRESS_TEST_PLAIN : `${INTERVAL_SCOPE} It shows how precise the simulation is, not how certain the future is.`}</p>
                </div>
              </>
            ) : (
              <h2 id="headline" className="headline">
                <span className="sentence">{phase === "running" ? "Starting the simulation…" : "No results to show."}</span>
              </h2>
            )}
            {(running || result) && (
              <div className="progress">
                <div className="progress-row">
                  <span className="num" data-testid="path-counter">
                    {formatInt(result?.pathsDone ?? 0)} of {formatInt(result?.pathsTotal ?? request.pathCount)} paths
                    {result && result.pathsTotal !== request.pathCount ? " across all portfolios and models" : ""}
                    {result ? ` (${formatPct(pct, 0)})` : ""}
                  </span>
                  {running && (
                    <button type="button" className="btn btn-secondary" onClick={onCancel}>
                      <Icon name="x" /> Stop the run
                    </button>
                  )}
                  {!running && result && (
                    <span className="muted">Finished in {(result.provenance.elapsedMs / 1000).toFixed(1)} s</span>
                  )}
                </div>
                <div
                  className="progress-bar"
                  role="progressbar"
                  aria-label="Simulation progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(pct * 100)}
                >
                  <span style={{ width: `${pct * 100}%` }} />
                </div>
                <p className="visually-hidden" aria-live="polite">
                  {result ? `${formatPct(pct, 0)} of paths done.${headline ? ` ${headline.figure} ${headline.sentence}` : ""}` : ""}
                </p>
              </div>
            )}
          </div>
          {headline && hasData && !stress && (
            <Futures
              outOf100={headline.outOf100}
              reachedLabel={goal !== undefined && metrics?.goalProbability ? "reach the goal" : "end below what was paid in"}
              missedLabel={goal !== undefined && metrics?.goalProbability ? "fall short" : "end at or above it"}
            />
          )}
        </section>

        {hasData && metrics && result && (
          <div style={{ opacity: interim ? 0.92 : 1 }}>
            <section className="answer-cards" aria-label="Three key results">
              <article className="answer-card">
                <h2>Typical ending value</h2>
                <p className="answer-value">{formatMoney(metrics.terminalQuantiles.p50.value, currency)}</p>
                <p>Half of these {unit.plural} end above this value and half below.</p>
              </article>
              <article className="answer-card">
                <h2>Bad case</h2>
                <p className="answer-value">{formatMoney(metrics.terminalQuantiles.p5.value, currency)}</p>
                <p>{worstFiveText(metrics.terminalQuantiles.p5, currency, unit)}</p>
              </article>
              <article className="answer-card">
                <h2>{stress ? "Past periods below what was paid in" : "Chance of ending below what was paid in"}</h2>
                <p className="answer-value">{formatPct(metrics.lossProbability.value, 0)}</p>
                <p>{explain.loss}</p>
              </article>
            </section>

            <LeversPanel
              request={request}
              baseSeed={result.provenance.seed}
              portfolioId={portfolio.id}
              model={model}
              ready={!running && !stress && result.status === "final"}
              waitingText={stress ? "Sensitivity comparisons use simulated futures; they are not shown for the historical stress test." : "The comparisons start when this run is complete."}
              baseline={goal !== undefined ? metrics.goalProbability : metrics.terminalQuantiles.p50}
            />

            <section className="section" aria-labelledby="fan-title">
              <div className="section-head">
                <div>
                  <h2 id="fan-title">How the value could develop</h2>
                  <p>
                    Each year, the dark band holds the middle half of the {unit.plural} and the light band holds 9 in 10.
                    The middle line is the typical outcome.
                    {request.inflationAdjusted ? " Amounts are in today's money." : " Amounts are in future money, before inflation."}
                  </p>
                </div>
                {metrics.examplePaths.length > 0 && (
                  <label className="checkbox" style={{ padding: 0 }}>
                    <input type="checkbox" checked={showPaths} onChange={(e) => setShowPaths(e.target.checked)} />
                    <span>Show {metrics.examplePaths.length} example paths</span>
                  </label>
                )}
              </div>
              <div className="fan-layout">
                <div className="chart-surface">
                  <FanChart
                    unit={unit}
                  bands={metrics.yearlyBands}
                  initialAmount={request.initialAmount}
                  examplePaths={metrics.examplePaths}
                  showPaths={showPaths}
                  goal={goal}
                  currency={currency}
                    title={`Value over time for ${portfolio.label}`}
                  />
                </div>
                <LineKey unit={unit} />
              </div>
            </section>

            <details className="show-details">
              <summary>Show details</summary>
              {result.warnings.length > 1 && (
                <div className="details-warnings">
                  {result.warnings.slice(1).map((w) => <Notice kind="warn" key={w}><p>{w}</p></Notice>)}
                </div>
              )}
              <div style={{ marginTop: 24 }}><Guide unit={unit} /></div>

            <section className="section" aria-labelledby="end-title">
              <div className="two-col">
                <div>
                  <div className="section-head">
                    <div>
                      <h2 id="end-title">Where the plan could end</h2>
                      <p>
                        How many {unit.plural} end at each value after {request.horizonYears} years. Tall bars are common
                        outcomes; the low bars at each end are rare ones.
                      </p>
                    </div>
                  </div>
                  <div className="chart-surface">
                    <Histogram
                      unit={unit}
                      binEdges={metrics.terminalHistogram.binEdges}
                      counts={metrics.terminalHistogram.counts}
                      goal={goal}
                      currency={currency}
                      title={`Ending values for ${portfolio.label}`}
                    />
                  </div>
                </div>
                <dl className="facts" aria-label="Key figures">
                  <div className="fact">
                    <dt>Middle outcome (median)</dt>
                    <dd>
                      <span className="value">{formatMoney(metrics.terminalQuantiles.p50.value, currency)}</span>
                      <br />
                      Half of the {unit.plural} end above this, half below. {explain.middle}{" "}
                      {!stress && (
                        <span className="range">
                          Simulation range {formatMoney(metrics.terminalQuantiles.p50.ciLow, currency)} to{" "}
                          {formatMoney(metrics.terminalQuantiles.p50.ciHigh, currency)}.
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="fact">
                    <dt>
                      <Term explain="The 5th percentile of ending values, sometimes called value at risk (VaR) at 95%. 5 paths in 100 end below it.">
                        Bad case
                      </Term>
                    </dt>
                    <dd>
                      <span className="value">{formatMoney(metrics.terminalQuantiles.p5.value, currency)}</span>
                      <br />
                      {worstFiveText(metrics.terminalQuantiles.p5, currency, unit)} {explain.badCase}
                    </dd>
                  </div>
                  <div className="fact">
                    <dt>
                      <Term explain="The average of the worst 5% of ending values, also called conditional value at risk (CVaR) or expected shortfall. It says how bad the bad cases are on average.">
                        Average of the worst cases
                      </Term>
                    </dt>
                    <dd>
                      <span className="value">{formatMoney(metrics.cvar5.value, currency)}</span>
                      <br />
                      {cvarText(metrics.cvar5, currency, unit)} {explain.worstAverage}
                    </dd>
                  </div>
                  <div className="fact">
                    <dt>{stress ? "Share of past periods ending below what was paid in" : "Chance of ending below what was paid in"}</dt>
                    <dd>
                      <span className="value">{formatPct(metrics.lossProbability.value)}</span>
                      <br />
                      {explain.loss} In this plan you put in {formatMoney(result.totalContributed, currency)} in total.{" "}
                      {!stress && <span className="range">Simulation range: {rangeText(metrics.lossProbability)}.</span>}
                    </dd>
                  </div>
                  {request.monthlyContribution < 0 && (
                    <div className="fact">
                      <dt>{stress ? "Share of past periods where the money runs out" : "Chance the money runs out"}</dt>
                      <dd>
                        <span className="value">{formatPct(metrics.ruinProbability.value)}</span>
                        <br />
                        {explain.ruin} Counted up to year {request.horizonYears}.{" "}
                        {!stress && <span className="range">Simulation range: {rangeText(metrics.ruinProbability)}.</span>}
                      </dd>
                    </div>
                  )}
                  <div className="fact">
                    <dt>{stress ? "About these numbers" : "About the simulation ranges"}</dt>
                    <dd>{stress ? STRESS_TEST_PLAIN : INTERVAL_PLAIN}</dd>
                  </div>
                </dl>
              </div>
            </section>

            <section className="section" aria-labelledby="dd-title">
              <div className="section-head">
                <div>
                  <h2 id="dd-title">
                    How far it could fall along the way (
                    <Term explain="Maximum drawdown: the largest drop from a previous high to a later low on a path, measured month by month. A plan can end well and still fall a long way first.">
                      drawdown
                    </Term>
                    )
                  </h2>
                  <p>{drawdownText(metrics.maxDrawdownQuantiles.p50, metrics.maxDrawdownQuantiles.p95, unit)}</p>
                  <p className="small muted">{explain.drawdown}</p>
                </div>
              </div>
              <DrawdownBars p50={metrics.maxDrawdownQuantiles.p50.value} p95={metrics.maxDrawdownQuantiles.p95.value} />
            </section>

            {request.portfolios.length > 1 && (
              <Compare request={request} result={result} model={model} series={SERIES} />
            )}

            <ModelAgreement request={request} result={result} series={SERIES} />

            <section className="section" aria-labelledby="assumptions-title">
              <div className="section-head">
                <div>
                  <h2 id="assumptions-title">Assumptions behind these numbers</h2>
                  <p>Everything above depends on these inputs. Change them in the planner and run again to see how much they matter.</p>
                </div>
                <button type="button" className="btn btn-secondary" onClick={() => navigate("plan")}>
                  Change the inputs
                </button>
              </div>
              <AssumptionsCard request={request} result={result} />
              {!running && <SaveScenario request={request} fingerprint={result.provenance.fingerprint} />}
            </section>
            </details>
          </div>
        )}

      </div>
    </div>
  );
}

function DrawdownBars({ p50, p95 }: { p50: number; p95: number }) {
  const rows = [
    { label: "Typical", value: p50 },
    { label: "1 in 20", value: p95 },
  ];
  return (
    <div style={{ display: "grid", gap: 12, maxWidth: 560 }} aria-hidden="true">
      {rows.map((r) => (
        <div key={r.label} style={{ display: "grid", gridTemplateColumns: "110px 1fr 52px", gap: 12, alignItems: "center" }}>
          <span className="small">{r.label}</span>
          <span style={{ height: 14, background: "var(--surface-2)", borderRadius: 4, position: "relative", overflow: "hidden" }}>
            <span style={{ position: "absolute", inset: 0, width: `${Math.min(100, r.value * 100)}%`, background: "var(--c-bar)", borderRadius: 4 }} />
          </span>
          <span className="small num" style={{ textAlign: "right", fontWeight: 650 }}>
            -{formatPct(r.value, 0)}
          </span>
        </div>
      ))}
    </div>
  );
}
