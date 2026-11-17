import type { ModelId, RunRequest, RunResult } from "../../contracts/types";
import { ProbabilityStrip } from "../charts/ProbabilityStrip";
import { formatInt, formatPct } from "../lib/format";
import { agreementText, HISTORICAL_MODELS, MODEL_NAMES, MODEL_ORDER, MODEL_SHORT, rangeText } from "../lib/wording";

/** Why only one model ran, and how to get a comparison. */
function singleModelNote(request: RunRequest): string {
  const name = MODEL_NAMES[request.models[0]!].toLowerCase();
  const historical = request.data.kind !== "assumptions";
  return historical
    ? `This run used one model (${name}). Turn on more models under Options in the planner to compare them: up to four with historical data.`
    : `This run used one model (${name}). The Student-t model also works with your own assumptions; the historical bootstrap and the historical replay need historical data (a bundled snapshot or an uploaded CSV).`;
}

export function ModelAgreement({ request, result, series }: { request: RunRequest; result: RunResult; series: string[] }) {
  const multi = request.models.length > 1;
  const models = MODEL_ORDER.filter((m) => request.models.includes(m));
  return (
    <section className="section" aria-labelledby="agree-title">
      <div className="section-head">
        <div>
          <h2 id="agree-title">Do the models agree?</h2>
          <p>
            No return model is right. Comparing several gives a rough sense of how much the answer depends on the model
            choice, an error the simulation ranges do not include.
          </p>
        </div>
      </div>
      {!multi && <p className="muted">{singleModelNote(request)}</p>}
      {multi &&
        request.portfolios.map((p, i) => {
          const agree = result.modelAgreement[p.id];
          if (!agree) return null;
          const color = series[i] ?? "var(--s1)";
          const all = models
            .map((m: ModelId) => {
              const ms = result.perPortfolio[p.id]?.[m];
              const e = ms ? (agree.metric === "goalProbability" ? ms.goalProbability : ms.lossProbability) : undefined;
              return e && ms ? { key: m, label: MODEL_NAMES[m], short: MODEL_SHORT[m], estimate: e, color, stress: !!ms.isStressTest, windows: ms.windows } : null;
            })
            .filter((r): r is NonNullable<typeof r> => r !== null);
          // Probabilities go on the strip; the replay is a count of overlapping past periods, listed apart.
          const rows = all.filter((r) => !r.stress);
          const stressRows = all.filter((r) => r.stress);
          // Range over the probability models only, so the replay's count never widens it.
          const values = rows.map((r) => r.estimate.value);
          const text = rows.length
            ? agreementText(Math.min(...values), Math.max(...values), agree.metric, rows.length)
            : agreementText(agree.min, agree.max, agree.metric, 1);
          return (
            <div className="agree-row" key={p.id}>
              <h3 style={{ margin: 0 }}>
                <span className="series-dot" style={{ background: color }} aria-hidden="true" />
                {p.label}
              </h3>
              <p style={{ margin: 0 }}>{text}</p>
              <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                {rows.map((r) => (
                  <li key={r.key}>
                    {r.label}: {formatPct(r.estimate.value)} (simulation range {rangeText(r.estimate)})
                  </li>
                ))}
                {stressRows.map((r) => (
                  <li key={r.key} data-testid="agree-stress">
                    {r.label} (stress test): {formatPct(r.estimate.value)} of{" "}
                    {r.windows !== undefined ? formatInt(r.windows) : "the"} overlapping past periods. Not a probability, so it
                    is not on the chart.
                  </li>
                ))}
              </ul>
              {rows.length > 0 && (
                <div style={{ maxWidth: 560 }}>
                  <ProbabilityStrip rows={rows} label={text} />
                </div>
              )}
            </div>
          );
        })}
      {multi && models.some((m) => HISTORICAL_MODELS.has(m)) && (
        <p className="small muted" style={{ marginTop: 12 }}>
          The historical models can only repeat what is in the data. A future unlike the past is outside what they show.
        </p>
      )}
    </section>
  );
}
