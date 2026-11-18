// "What changes the answer" (DEF-1). After the main run finishes, re-runs the plan with one input
// moved at a time (simulation.runLevers, 10,000 paths each) and describes each result in a plain
// sentence with a small bar. Describes, never recommends (no advice language).
import { useEffect, useMemo, useRef, useState } from "react";
import type { Estimate, LeverResult, LeverSpec, ModelId, RunRequest } from "../../contracts/types";
import { simulation } from "../services";
import { formatInt } from "../lib/format";
import { changeText, formatLeverValue, LEVER_PATHS, leverSentence, leverSpecs, leverValue } from "../lib/levers";
import { t } from "../i18n";

interface Props {
  request: RunRequest;
  /** Seed resolved by the base run (including when the user left the seed blank). */
  baseSeed?: string;
  portfolioId: string;
  model: ModelId;
  /** True once the main run has a final result; levers start only then. */
  ready: boolean;
  /** Why the levers are not shown yet, when not ready. */
  waitingText: string;
  /** The main run's value of the same metric, used until a lever run reports its own baseline. */
  baseline?: Estimate;
}

type PanelState =
  | { kind: "idle" }
  | { kind: "running"; results: LeverResult[] }
  | { kind: "done"; results: LeverResult[]; ms: number }
  | { kind: "error"; message: string };

export function LeversPanel({ request, baseSeed, portfolioId, model, ready, waitingText, baseline }: Props) {
  // One portfolio and one model: the ones on screen. Changing either re-runs the levers.
  const base = useMemo<RunRequest>(() => {
    const portfolio = request.portfolios.find((p) => p.id === portfolioId) ?? request.portfolios[0]!;
    return { ...request, seed: baseSeed ?? request.seed, portfolios: [portfolio], models: [model] };
  }, [request, baseSeed, portfolioId, model]);
  const specs = useMemo(() => leverSpecs(base), [base]);
  const [state, setState] = useState<PanelState>({ kind: "idle" });
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);

  useEffect(() => {
    // Every start gets a new generation; results from an older one are stale and dropped.
    const gen = ++generation.current;
    if (!ready) {
      setState({ kind: "idle" });
      return;
    }
    const ac = new AbortController();
    const started = performance.now();
    setState({ kind: "running", results: [] });
    simulation
      .runLevers(
        base,
        specs,
        (results) => {
          if (generation.current === gen) setState({ kind: "running", results });
        },
        ac.signal,
        LEVER_PATHS,
      )
      .then((results) => {
        if (generation.current === gen) setState({ kind: "done", results, ms: performance.now() - started });
      })
      .catch((e: unknown) => {
        if (generation.current !== gen || ac.signal.aborted) return;
        setState({ kind: "error", message: e instanceof Error ? e.message : String(e) });
      });
    return () => ac.abort();
  }, [base, specs, ready, attempt]);

  const results = state.kind === "running" || state.kind === "done" ? state.results : [];
  const hasGoal = base.goalAmount !== undefined;
  const reruns = specs.length * 2;

  return (
    <section className="section levers" aria-labelledby="levers-title" data-testid="levers">
      <div className="section-head">
        <div>
          <h2 id="levers-title">{t("What changes the answer")}</h2>
          <p>{t("Each line runs the plan again with one input changed and everything else the same, using")}{" "}
            {formatInt(LEVER_PATHS)}{" "}{t("simulated futures. It shows how much each input matters under these assumptions; it is not a suggestion to change it.")}</p>
        </div>
      </div>
      {!ready && <p className="muted levers-wait">{waitingText}</p>}
      {state.kind === "error" && (
        <div className="notice notice-error" role="alert">
          <div>
            <p>{t("The comparisons could not be worked out:")}{" "}{state.message}</p>
            <button type="button" className="btn btn-secondary" style={{ marginTop: 8 }} onClick={() => setAttempt((a) => a + 1)}>{t("Try again")}</button>
          </div>
        </div>
      )}
      {ready && state.kind !== "error" && (
        <ul className="lever-list" aria-busy={state.kind === "running"}>
          {specs.flatMap((spec) =>
            (["down", "up"] as const).map((direction) => {
              const r = results.find((x) => x.lever === spec.id && x.direction === direction);
              return (
                <LeverRow
                  key={`${spec.id}-${direction}`}
                  base={base}
                  spec={spec}
                  direction={direction}
                  result={r}
                  baseline={r?.baseline ?? baseline}
                  all={results}
                  hasGoal={hasGoal}
                />
              );
            }),
          )}
        </ul>
      )}
      {state.kind === "done" && (
        <p className="small muted" data-testid="levers-time">
          {reruns}{" "}{t("re-runs in")}{" "}{(state.ms / 1000).toFixed(1)} s.{" "}
          {hasGoal ? t("Figures are the share of simulated futures that reach the goal.") : t("Figures are the typical (median) ending value.")}
        </p>
      )}
    </section>
  );
}

function LeverRow({
  base,
  spec,
  direction,
  result,
  baseline,
  all,
  hasGoal,
}: {
  base: RunRequest;
  spec: LeverSpec;
  direction: "down" | "up";
  result?: LeverResult;
  baseline?: Estimate;
  all: LeverResult[];
  hasGoal: boolean;
}) {
  const value = result?.value ?? leverValue(base, spec, direction);
  const sentence = leverSentence(base, spec.id, value);
  const status = result?.status ?? "pending";
  const metric = result?.metric ?? (hasGoal ? "goalProbability" : "terminalMedian");
  const done = status === "done" && result?.result && baseline;

  return (
    <li className={`lever-row lever-${status}`} data-testid={`lever-${spec.id}-${direction}`} data-status={status}>
      <span className="lever-sentence">{sentence}</span>
      {done ? (
        <>
          <span className="lever-outcome">
            <span className="num">
              {formatLeverValue(metric, baseline!, base.currency)} <span aria-hidden="true">→</span>
              <span className="visually-hidden">{" "}{t("becomes")}{" "}</span> <strong>{formatLeverValue(metric, result!.result!, base.currency)}</strong>
            </span>
            <span className="lever-change">{changeText(metric, baseline!, result!.result!, base.currency)}</span>
          </span>
          <LeverBar metric={metric} from={baseline!.value} to={result!.result!.value} max={maxOf(all, baseline!)} />
        </>
      ) : (
        <span className="lever-outcome lever-status">
          {status === "pending" && <span className="pulse">{t("Working this out…")}</span>}
          {status === "failed" && <>{t("Could not be worked out")}{result?.reason ? `: ${result.reason}` : "."}</>}
          {status === "skipped" && <>{t("Not shown")}{result?.reason ? `: ${result.reason}` : "."}</>}
        </span>
      )}
    </li>
  );
}

function maxOf(all: LeverResult[], baseline: Estimate): number {
  return Math.max(baseline.value, ...all.map((r) => r.result?.value ?? 0));
}

/** A track from 0 to 100% (or 0 to the largest median); a tick at the current answer, a bar to the new one. */
function LeverBar({ metric, from, to, max }: { metric: LeverResult["metric"]; from: number; to: number; max: number }) {
  const top = metric === "terminalMedian" ? Math.max(max * 1.08, 1) : 1;
  const x = (v: number) => `${Math.max(0, Math.min(100, (v / top) * 100))}%`;
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  return (
    <span className="lever-bar" aria-hidden="true">
      <span className="lever-track" />
      <span className={`lever-span ${to >= from ? "up" : "down"}`} style={{ left: x(lo), width: `calc(${x(hi)} - ${x(lo)})` }} />
      <span className="lever-tick" style={{ left: x(from) }} />
      <span className={`lever-dot ${to >= from ? "up" : "down"}`} style={{ left: x(to) }} />
    </span>
  );
}

