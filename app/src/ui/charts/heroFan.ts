// The landing page's decorative fan of simulated paths (backlog A1).
//
// Iteration 1 revealed the fan left to right over 2.6 s with requestAnimationFrame, redrawing all
// 170 paths and re-reading CSS variables every frame, so the right edge appeared only after 2.6 s.
// Now the paths are generated once per page load (deterministic seed, ~20k normal draws, well under
// a millisecond) and drawn completely in a single synchronous pass before the first paint, with two
// batched strokes (reached / missed) instead of 170. The only motion is a 240 ms CSS fade-in,
// switched off under prefers-reduced-motion.
import { mulberry32, normalSource } from "../lib/rng";

export const HERO_PATHS = 170;
export const HERO_STEPS = 120;
export const HERO_GOAL = 0.62;
const SEED = 20261117;

export interface HeroFan {
  /** Row-major [path][step], HERO_STEPS + 1 values per path, starting at 0. */
  values: Float32Array;
  /** 1 if the path ends at or above the goal. */
  reached: Uint8Array;
}

let cached: HeroFan | null = null;

/** Generates the fan once and caches it: same picture on every visit, no work on re-render. */
export function heroFan(): HeroFan {
  if (cached) return cached;
  const normal = normalSource(mulberry32(SEED));
  const stride = HERO_STEPS + 1;
  const values = new Float32Array(HERO_PATHS * stride);
  const reached = new Uint8Array(HERO_PATHS);
  for (let p = 0; p < HERO_PATHS; p++) {
    let v = 0;
    for (let t = 1; t <= HERO_STEPS; t++) {
      v += 0.0052 + 0.034 * normal();
      values[p * stride + t] = v;
    }
    reached[p] = v >= HERO_GOAL ? 1 : 0;
  }
  cached = { values, reached };
  return cached;
}

export interface HeroColors {
  reached: string;
  missed: string;
  goal: string;
}

/** Minimal 2D context surface used here (keeps the function testable without a real canvas). */
export type HeroCtx = Pick<
  CanvasRenderingContext2D,
  | "setTransform"
  | "clearRect"
  | "beginPath"
  | "moveTo"
  | "lineTo"
  | "stroke"
  | "setLineDash"
  | "strokeStyle"
  | "globalAlpha"
  | "lineWidth"
  | "lineJoin"
>;

/** Draws the whole fan at once. w/h are CSS pixels; the caller sizes the backing store. */
export function drawHeroFan(ctx: HeroCtx, w: number, h: number, dpr: number, colors: HeroColors, fan: HeroFan = heroFan()): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const narrow = w < 720;
  const x0 = narrow ? w * 0.04 : Math.max(w * 0.5, Math.min(w * 0.58, 720));
  const x1 = w * 0.985;
  const yMid = narrow ? h * 0.36 : h * 0.62;
  const spread = narrow ? h * 0.3 : h * 0.42;
  const dx = (x1 - x0) / HERO_STEPS;
  const k = spread * 0.9;
  const stride = HERO_STEPS + 1;

  ctx.lineWidth = 1;
  ctx.lineJoin = "round";
  // One batched path per colour: two stroke() calls in total.
  for (const group of [0, 1] as const) {
    ctx.strokeStyle = group ? colors.reached : colors.missed;
    ctx.globalAlpha = group ? 0.36 : 0.3;
    ctx.beginPath();
    for (let p = 0; p < HERO_PATHS; p++) {
      if (fan.reached[p] !== group) continue;
      const base = p * stride;
      ctx.moveTo(x0, yMid);
      for (let t = 1; t <= HERO_STEPS; t++) ctx.lineTo(x0 + t * dx, yMid - fan.values[base + t]! * k);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = colors.goal;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x0, yMid - HERO_GOAL * k);
  ctx.lineTo(x1, yMid - HERO_GOAL * k);
  ctx.stroke();
  ctx.setLineDash([]);
}
