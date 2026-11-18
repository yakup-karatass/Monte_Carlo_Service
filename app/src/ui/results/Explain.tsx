// Beginner explanations on the results page: the "What am I looking at?" guide and the
// chart key in words beside the fan chart (backlog A2).
import { guideEntries, lineExplanations, type LineExplanation, type Unit } from "../lib/explain";
import { t } from "../i18n";

const SWATCH: Record<LineExplanation["key"], { kind: "edge" | "line"; band: string }> = {
  p95: { kind: "edge", band: "var(--c-band-outer)" },
  p75: { kind: "edge", band: "var(--c-band-inner)" },
  p50: { kind: "line", band: "var(--c-median)" },
  p25: { kind: "edge", band: "var(--c-band-inner)" },
  p5: { kind: "edge", band: "var(--c-band-outer)" },
};

/** A small picture of where the line sits: a band with its top or bottom edge marked, or the middle line. */
function LineSwatch({ k }: { k: LineExplanation["key"] }) {
  const s = SWATCH[k];
  const top = k === "p95" || k === "p75";
  return (
    <svg width="28" height="18" viewBox="0 0 28 18" aria-hidden="true" focusable="false" className="line-swatch">
      {s.kind === "line" ? (
        <>
          <rect x="0" y="3" width="28" height="12" rx="2" fill="var(--c-band-inner)" />
          <line x1="0" x2="28" y1="9" y2="9" stroke="var(--c-median)" strokeWidth="2.5" />
        </>
      ) : (
        <>
          <rect x="0" y={top ? 6 : 0} width="28" height="12" rx="2" fill={s.band} />
          <line x1="0" x2="28" y1={top ? 6 : 12} y2={top ? 6 : 12} stroke="var(--ink-2)" strokeWidth="1.5" />
        </>
      )}
    </svg>
  );
}

/** The fan chart's lines explained in words, top to bottom. Always visible next to the chart. */
export function LineKey({ unit }: { unit?: Unit }) {
  return (
    <div className="line-key" data-testid="line-key">
      <h3>{t("How to read this chart")}</h3>
      <dl>
        {lineExplanations(unit).map((l) => (
          <div key={l.key} className="line-key-row">
            <dt>
              <LineSwatch k={l.key} />
              <span>
                {l.looks} <span className="line-key-name">({l.name})</span>
              </span>
            </dt>
            <dd>{l.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Expandable guide that explains every chart and figure on the page. */
export function Guide({ unit }: { unit?: Unit }) {
  return (
    <details className="guide" data-testid="guide">
      <summary>{t("What am I looking at?")}</summary>
      <div className="guide-body">
        <p>{t("A short guide to every chart and number on this page, in plain words. Nothing here is a forecast or advice: it describes what the simulation produced under the assumptions you entered.")}</p>
        <dl>
          {guideEntries(unit).map((e) => (
            <div key={e.term} className="guide-row">
              <dt>{e.term}</dt>
              <dd>{e.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </details>
  );
}
