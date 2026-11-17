import { useLayoutEffect, useRef } from "react";
import { href } from "../router";
import { drawHeroFan } from "../charts/heroFan";

/**
 * Fan of simulated paths behind the hero. Decorative. Drawn completely in one synchronous pass
 * before the first paint (no progressive reveal); the only motion is a short CSS fade-in that
 * prefers-reduced-motion switches off. Redrawn on resize and theme change.
 */
function FanCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext?.("2d");
    if (!canvas || !ctx) return;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) return;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const css = getComputedStyle(document.documentElement);
      drawHeroFan(ctx, w, h, dpr, {
        reached: css.getPropertyValue("--c-reached").trim() || "#1c5cab",
        missed: css.getPropertyValue("--c-missed").trim() || "#9aa6b2",
        goal: css.getPropertyValue("--c-goal").trim() || "#c4470f",
      });
    };
    draw();

    // Coalesce bursts of resize events into one redraw per frame.
    let raf = 0;
    const redraw = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    };
    window.addEventListener("resize", redraw);
    window.addEventListener("risklens-theme", redraw);
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    mq?.addEventListener?.("change", redraw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", redraw);
      window.removeEventListener("risklens-theme", redraw);
      mq?.removeEventListener?.("change", redraw);
    };
  }, []);
  return <canvas ref={ref} className="hero-canvas" aria-hidden="true" data-testid="hero-canvas" />;
}

export function Landing() {
  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <FanCanvas />
        <div className="wrap hero-content">
          <div className="hero-text">
            <h1 id="hero-title">See the range of outcomes before you invest.</h1>
            <p className="lede">
              Describe a savings plan and the portfolios you are weighing. RiskLens simulates 100,000 possible futures and
              shows how likely the plan is to reach your goal, how bad it could get, and how sure that answer is.
            </p>
            <div className="btn-row">
              <a className="btn btn-primary btn-lg" href={href("plan")}>
                Try it
              </a>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  const target = document.getElementById("how-title");
                  target?.scrollIntoView({ behavior: "smooth", block: "start" });
                  target?.focus({ preventScroll: true });
                }}
              >
                How it works
              </button>
            </div>
            <p className="fact-line">Free, no signup. The simulation runs on your device; nothing you enter leaves it.</p>
          </div>
        </div>
      </section>

      <section className="explain" id="how-it-works" aria-labelledby="how-title">
        <div className="wrap">
          <h2 id="how-title" tabIndex={-1}>What a Monte Carlo simulation does</h2>
          <p className="muted">
            A single projected return hides how wide the range of outcomes is. A Monte Carlo simulation replaces that one number
            with many plausible futures.
          </p>
          <ol className="explain-grid" style={{ listStyle: "none", padding: 0 }}>
            <li className="explain-step">
              <span className="step-no">Step 1</span>
              <h3>Describe the plan</h3>
              <p>Starting amount, monthly contribution, time horizon, a goal, and the assets you would hold, with your own return assumptions or historical data.</p>
            </li>
            <li className="explain-step">
              <span className="step-no">Step 2</span>
              <h3>Draw many futures</h3>
              <p>The simulator draws 100,000 sequences of monthly returns from a return model and plays the plan through each one, month by month.</p>
            </li>
            <li className="explain-step">
              <span className="step-no">Step 3</span>
              <h3>Read the spread</h3>
              <p>You see the share of futures that reach the goal, how low the bad cases go, and an interval that shows how precise the estimate is.</p>
            </li>
          </ol>
        </div>
      </section>

      <section className="trust" aria-labelledby="trust-title">
        <div className="wrap">
          <h2 id="trust-title">Numbers you can check</h2>
          <ul className="trust-list">
            <li>
              <strong>Every figure has an interval</strong>
              <span>Each probability comes with the range the simulation supports, and a note that the range covers simulation error only.</span>
            </li>
            <li>
              <strong>Four return models, side by side</strong>
              <span>
                Smooth returns, fat tails, a bootstrap of real past months and a replay of real past periods. A model agreement
                panel shows how much the answer moves when the return model changes.
              </span>
            </li>
            <li>
              <strong>Assumptions on the same page</strong>
              <span>The model, data source and license, fees, inflation and rebalancing sit next to every result.</span>
            </li>
            <li>
              <strong>Reproducible results</strong>
              <span>Each run records its seed, engine version and a fingerprint, so the same inputs give the same numbers.</span>
            </li>
          </ul>
          <p className="small muted" style={{ marginTop: 24 }}>
            Educational simulation. Results are hypothetical and depend on the assumptions you enter. This is not investment advice.
          </p>
        </div>
      </section>
    </>
  );
}
