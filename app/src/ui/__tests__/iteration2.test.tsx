import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RunRequest, RunResult, Snapshot, ValidationReport } from "../../contracts/types";
import { createMockSimulation } from "../mocks/simulation";
import { createMockData } from "../mocks/data";
import { defaultDraft, toRunRequest } from "../wizard/draft";
import { ResultsView } from "../pages/Results";
import { Landing } from "../pages/Landing";
import { loadReport, ReportView, Validation } from "../pages/Validation";
import { AppStateProvider } from "../state/AppState";
import { Wizard } from "../pages/Wizard";
import { ModelAgreement } from "../results/ModelAgreement";
import { CaveatList, DevOnlyNotice, blockLengthText } from "../components/DataNotes";
import { drawHeroFan, heroFan, HERO_PATHS, HERO_STEPS, type HeroCtx } from "../charts/heroFan";
import { figureExplanations, guideEntries, INTERVAL_PLAIN, lineExplanations, PAST_PERIODS } from "../lib/explain";
import { FORBIDDEN_PHRASES, MODEL_NAMES, MODEL_ORDER, stressHeadline } from "../lib/wording";
import { logLogSlope, parseValidationReport } from "../lib/validationReport";

const finalResult = (request: RunRequest): Promise<RunResult> => createMockSimulation({ roundDelayMs: 0 }).run(request, () => {});
const snapshotRequest = (models: RunRequest["models"]): RunRequest => ({
  ...toRunRequest(defaultDraft("goal")),
  portfolios: [{ id: "p1", label: "60/40", weights: { us_tbill_3m: 0.4, us_treasury_10y: 0.6 } }],
  data: { kind: "snapshot", snapshotId: "mock-2026-11-01-000000" },
  models,
  pathCount: 10_000,
  horizonYears: 10,
  seed: "11",
});

function fakeCtx() {
  const calls = { stroke: 0, lineTo: 0, moveTo: 0 };
  const ctx = {
    setTransform: () => {},
    clearRect: () => {},
    beginPath: () => {},
    moveTo: () => void calls.moveTo++,
    lineTo: () => void calls.lineTo++,
    stroke: () => void calls.stroke++,
    setLineDash: () => {},
    strokeStyle: "",
    globalAlpha: 1,
    lineWidth: 1,
    lineJoin: "miter",
  } as unknown as HeroCtx;
  return { ctx, calls };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/* ---------- A1 landing graphic ---------- */
describe("landing fan (A1)", () => {
  it("is deterministic and cheap to generate", () => {
    const a = heroFan();
    expect(heroFan()).toBe(a); // cached: no work on later renders
    expect(a.values).toHaveLength(HERO_PATHS * (HERO_STEPS + 1));
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) {
      const { ctx } = fakeCtx();
      drawHeroFan(ctx, 1280, 800, 1, { reached: "#00f", missed: "#999", goal: "#f60" }, a);
    }
    expect((performance.now() - t0) / 20).toBeLessThan(25);
  });

  it("draws the complete fan in one pass with two batched strokes (plus the goal line)", () => {
    const { ctx, calls } = fakeCtx();
    drawHeroFan(ctx, 1280, 800, 2, { reached: "#00f", missed: "#999", goal: "#f60" });
    expect(calls.lineTo).toBe(HERO_PATHS * HERO_STEPS + 1); // every step of every path, plus the goal line
    expect(calls.stroke).toBe(3);
  });

  it("draws before the first paint, without waiting for animation frames", () => {
    const raf = vi.spyOn(window, "requestAnimationFrame");
    const { ctx, calls } = fakeCtx();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1280);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(800);
    render(<Landing />);
    expect(calls.lineTo).toBe(HERO_PATHS * HERO_STEPS + 1);
    expect(raf).not.toHaveBeenCalled();
    expect(screen.getByTestId("hero-canvas")).toHaveAttribute("aria-hidden", "true");
  });
});

/* ---------- A2 beginner explanations ---------- */
describe("beginner explanations (A2)", () => {
  it("explains every line in plain words", () => {
    const lines = Object.fromEntries(lineExplanations().map((l) => [l.key, l.text]));
    expect(lines.p50).toMatch(/Half of the simulated futures end above this line and half end below it/);
    expect(lines.p50).toMatch(/not "nothing changes"/);
    expect(lines.p75).toMatch(/1 in 4 simulated futures ends higher/);
    expect(lines.p95).toMatch(/1 in 20 simulated futures ends higher/);
    expect(lines.p25).toMatch(/1 in 4 simulated futures ends lower/);
    expect(lines.p5).toMatch(/1 in 20 simulated futures ends lower/);
    expect(INTERVAL_PLAIN).toMatch(/how precise the simulation is, not how certain the future is/);
  });

  it("never uses advice or certainty wording in the explanations", () => {
    const all = [
      ...lineExplanations().map((l) => l.text),
      ...Object.values(figureExplanations()),
      ...guideEntries().flatMap((g) => [g.term, g.text]),
      ...guideEntries(PAST_PERIODS).map((g) => g.text),
      INTERVAL_PLAIN,
    ];
    for (const s of all) for (const re of FORBIDDEN_PHRASES) expect(s, `${re} in "${s}"`).not.toMatch(re);
  });

  it("shows the guide, the chart key in words and per-figure explanations on the results page", async () => {
    const request = { ...toRunRequest(defaultDraft("goal")), pathCount: 10_000, horizonYears: 10, seed: "3" };
    const result = await finalResult(request);
    render(<ResultsView request={request} result={result} phase="done" error={null} onCancel={() => {}} />);
    const guide = screen.getByTestId("guide");
    expect(within(guide).getByText("What am I looking at?")).toBeInTheDocument();
    await userEvent.setup().click(within(guide).getByText("What am I looking at?"));
    expect(guide).toHaveAttribute("open");
    const key = screen.getByTestId("line-key");
    expect(within(key).getByText(/Middle line/)).toBeInTheDocument();
    expect(within(key).getAllByRole("definition")).toHaveLength(5);
    expect(screen.getByText(/Middle line: half end above, half below/)).toBeInTheDocument();
    expect(screen.getAllByText(/how precise the simulation is, not how certain the future is/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Take the worst 1 in 20 simulated futures and average/).length).toBeGreaterThanOrEqual(2); // guide + key figure
  });
});

/* ---------- A4 new models ---------- */
describe("new models (A4)", () => {
  it("offers all four models; Student-t works with assumptions, the replay needs historical data", async () => {
    const user = userEvent.setup();
    render(
      <AppStateProvider initialDraft={defaultDraft()}>
        <Wizard />
      </AppStateProvider>,
    );
    await user.click(screen.getByRole("button", { name: "What you invest in" }));
    const t = screen.getByRole("checkbox", { name: /student-t \(fat tails\)/i });
    expect(t).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: /historical replay/i })).toBeDisabled();
    expect(screen.getByText(/big moves, up and down, happen more often/)).toBeInTheDocument();
    expect(screen.getByText(/every real past period of the same length/)).toBeInTheDocument();
    await user.click(t);
    expect(t).toBeChecked();
  });

  it("names every model", () => {
    for (const m of MODEL_ORDER) expect(MODEL_NAMES[m]).toBeTruthy();
  });

  it("labels the replay as a stress test with its window count and no probability language", async () => {
    const request = snapshotRequest(["replay"]);
    const result = await finalResult(request);
    expect(result.perPortfolio.p1!.replay!.isStressTest).toBe(true);
    render(<ResultsView request={request} result={result} phase="done" error={null} onCancel={() => {}} />);
    const h = screen.getByTestId("headline");
    expect(h).toHaveTextContent(/of 360past 10-year periods in the data would have reached/);
    expect(h.textContent).not.toMatch(/chance|probab|simulated paths/i);
    expect(screen.getAllByText(/Stress test: these 360 periods overlap/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("img", { name: /out of 100 simulated futures/ })).toBeNull();
    expect(screen.queryByText(/Simulation range/)).toBeNull();
    expect(screen.getByText("Share of past periods ending below what was paid in")).toBeInTheDocument();
  });

  it("stress headline counts periods", () => {
    const h = stressHeadline({ value: 0.5, ciLow: 0.5, ciHigh: 0.5, method: "windows" }, 360, "goal", 1000, "EUR", 15);
    expect(h.figure).toBe("180 of 360");
    for (const re of FORBIDDEN_PHRASES) expect(h.sentence + h.interval).not.toMatch(re);
  });

  it("model agreement handles four models and keeps the replay off the probability strip", async () => {
    const request = snapshotRequest(["lognormal", "studentT", "bootstrap", "replay"]);
    const result = await finalResult(request);
    render(<ModelAgreement request={request} result={result} series={["var(--s1)"]} />);
    expect(screen.getByText(/Lognormal model: /)).toBeInTheDocument();
    expect(screen.getByText(/Student-t model: /)).toBeInTheDocument();
    expect(screen.getByText(/Historical bootstrap: /)).toBeInTheDocument();
    expect(screen.getByTestId("agree-stress")).toHaveTextContent(/Historical replay \(stress test\): .* of 360 overlapping past periods/);
    const strip = screen.getByRole("img");
    expect(strip.querySelectorAll("circle")).toHaveLength(3);
    expect(screen.getByText(/Depending on the model|All 3 models give/)).toBeInTheDocument();
  });
});

/* ---------- B leftovers: license status, caveats, block length ---------- */
describe("data notes (B)", () => {
  it("shows development-only licenses prominently, with caveats", async () => {
    const snap: Snapshot = await createMockData().loadSnapshot("mock-2026-11-01-000000");
    render(
      <>
        <DevOnlyNotice snapshot={snap} />
        <CaveatList snapshot={snap} />
      </>,
    );
    expect(screen.getByTestId("dev-only-notice")).toHaveTextContent(/Development-only data\. US 10-year government bonds: the license allows development and testing/);
    expect(screen.getByTestId("caveats")).toHaveTextContent(/understate volatility/);
  });

  it("shows nothing when every series is cleared", async () => {
    const snap = await createMockData().loadSnapshot("mock-2026-11-01-000000");
    const cleared = { ...snap, assets: snap.assets.map((a) => ({ ...a, licenseStatus: "cleared" as const, caveats: [] })) };
    const { container } = render(
      <>
        <DevOnlyNotice snapshot={cleared} />
        <CaveatList snapshot={cleared} />
      </>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("describes the bootstrap block length", () => {
    expect(blockLengthText({ months: 14.24, method: "automatic" })).toMatch(/about 14.2 consecutive months on average, chosen automatically/);
    expect(blockLengthText({ months: 12, method: "fallback" })).toMatch(/fallback/);
  });

  it("puts the block length on the assumptions card", async () => {
    const request = snapshotRequest(["lognormal", "bootstrap"]);
    const result = await finalResult(request);
    render(<ResultsView request={request} result={result} phase="done" error={null} onCancel={() => {}} />);
    expect(screen.getByTestId("block-length")).toHaveTextContent(/14.2 consecutive months/);
  });

  it("puts Student-t ν and the replay window count on the assumptions card", async () => {
    const request = snapshotRequest(["lognormal", "studentT", "replay"]);
    const result = await finalResult(request);
    render(<ResultsView request={request} result={result} phase="done" error={null} onCancel={() => {}} />);
    expect(screen.getByTestId("student-t-dof")).toHaveTextContent(/ν = 5 degrees of freedom/);
    expect(screen.getByTestId("replay-windows")).toHaveTextContent(/360 overlapping/);
  });

  it("keeps the progress row the same height with and without the Stop button (CSS min-height)", async () => {
    const request = { ...toRunRequest(defaultDraft("goal")), pathCount: 10_000, horizonYears: 5 };
    const result = await finalResult(request);
    const { rerender, container } = render(
      <ResultsView request={request} result={{ ...result, status: "interim" }} phase="running" error={null} onCancel={() => {}} />,
    );
    expect(container.querySelector(".progress-row")).not.toBeNull();
    rerender(<ResultsView request={request} result={result} phase="done" error={null} onCancel={() => {}} />);
    // Same container element in both phases; the stylesheet gives it min-height: 44px (the button's height).
    expect(container.querySelector(".progress-row")).toHaveTextContent(/Finished in/);
  });
});

/* ---------- A6 validation report ---------- */
const REPORT: ValidationReport = {
  schemaVersion: 1,
  generatedAt: "2026-11-18T10:00:00Z",
  engineVersion: "0.2.0",
  gitCommit: "abcdef1234567890",
  environment: "local Windows x86_64",
  summary: { passed: 2, failed: 1, skipped: 1 },
  cases: [
    { id: "V1", name: "Zero volatility", category: "closed-form", status: "pass", tolerance: "< 1e-9", expected: "1.5", measured: "1.5" },
    { id: "V3", name: "Black-Scholes call", category: "closed-form", status: "fail", tolerance: "|error| < 4 SE", expected: "10.45", measured: "10.71" },
    { id: "V8", name: "Interval coverage", category: "coverage", status: "pass" },
    { id: "V11", name: "Reference", category: "cross-implementation", status: "skipped", details: "Python not installed" },
  ],
  convergence: [
    {
      caseId: "V7",
      label: "Goal probability",
      points: [
        { n: 1000, absError: 0.01, standardError: 0.015 },
        { n: 10000, absError: 0.004, standardError: 0.0047 },
        { n: 100000, absError: 0.001, standardError: 0.0015 },
      ],
      fittedSlope: -0.5,
    },
  ],
  benchmarks: [{ name: "100k × 30y × 3", paths: 100000, years: 30, assets: 3, ms: 2140, environment: "native release" }],
  calibration: [{ model: "lognormal", horizonYears: 10, windows: 600, coverage90: 0.87, note: "Overlapping windows" }],
};

describe("validation report parsing (A6)", () => {
  it("accepts a well-formed report", () => {
    const r = parseValidationReport(JSON.parse(JSON.stringify(REPORT)));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.report.cases).toHaveLength(4);
      expect(r.dropped).toBe(0);
    }
  });

  it("rejects a bad top level with a readable reason", () => {
    expect(parseValidationReport(null)).toEqual({ ok: false, reason: "the file is not a JSON object" });
    expect(parseValidationReport([])).toMatchObject({ ok: false });
    expect(parseValidationReport({ ...REPORT, schemaVersion: 2 })).toMatchObject({ ok: false, reason: /schema version 2/ });
    expect(parseValidationReport({ ...REPORT, generatedAt: "yesterday" })).toMatchObject({ ok: false, reason: /date/ });
    expect(parseValidationReport({ ...REPORT, summary: { passed: -1, failed: 0, skipped: 0 } })).toMatchObject({ ok: false, reason: /summary/ });
    expect(parseValidationReport({ ...REPORT, cases: "x" })).toMatchObject({ ok: false, reason: /cases/ });
  });

  it("drops malformed rows instead of failing, and caps text", () => {
    const r = parseValidationReport({
      ...REPORT,
      cases: [...REPORT.cases, { id: "V99", name: "x", category: "made-up", status: "pass" }, { id: 3 }, "junk", { id: "V2", name: "y".repeat(5000), category: "statistical", status: "pass" }],
      convergence: [{ caseId: "V7", label: "bad", points: [{ n: 0, absError: 1, standardError: 1 }] }],
      calibration: [{ model: "unknown", horizonYears: 1, windows: 1, coverage90: 0.5, note: "" }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.report.cases.map((c) => c.id)).toEqual(["V1", "V3", "V8", "V11", "V2"]);
    expect(r.report.cases[4]!.name.length).toBeLessThanOrEqual(600);
    expect(r.report.convergence).toBeUndefined();
    expect(r.report.calibration).toBeUndefined();
    expect(r.dropped).toBe(5);
  });

  it("fits a log-log slope", () => {
    const pts = [1e3, 1e4, 1e5].map((n) => ({ n, absError: 1 / Math.sqrt(n) }));
    expect(logLogSlope(pts)).toBeCloseTo(-0.5, 10);
    expect(logLogSlope([{ n: 10, absError: 1 }])).toBeUndefined();
  });

  it("treats a 404 or an HTML fallback as a missing report, and bad JSON as invalid", async () => {
    const res = (status: number, body: string, type = "application/json") =>
      new Response(body, { status, headers: { "content-type": type } });
    expect(await loadReport(async () => res(404, "nope"))).toEqual({ kind: "missing" });
    expect(await loadReport(async () => res(200, "<!doctype html>", "text/html"))).toEqual({ kind: "missing" });
    expect(await loadReport(async () => res(200, "{oops"))).toEqual({ kind: "invalid", reason: "the file is not valid JSON" });
    expect(await loadReport(async () => res(200, JSON.stringify({ schemaVersion: 1 })))).toMatchObject({ kind: "invalid" });
    expect(await loadReport(async () => res(200, JSON.stringify(REPORT)))).toMatchObject({ kind: "ok", dropped: 0 });
    expect(await loadReport(async () => Promise.reject(new Error("offline")))).toEqual({ kind: "missing" });
  });
});

describe("validation page (A6)", () => {
  it("says how the report is generated when none is published", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
    render(<Validation />);
    const missing = await screen.findByTestId("report-missing");
    expect(missing).toHaveTextContent(/npm run validate/);
    expect(missing).toHaveTextContent(/scripts\/validate\.sh/);
    expect(missing.textContent).not.toMatch(/coming soon/i);
  });

  it("explains an unreadable report", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ schemaVersion: 7 }), { status: 200 }));
    render(<Validation />);
    await waitFor(() => expect(screen.getByTestId("report-invalid")).toHaveTextContent(/could not be read: unsupported schema version 7/));
  });

  it("renders summary, cases, convergence, benchmarks and calibration", () => {
    render(<ReportView report={REPORT} dropped={0} />);
    const summary = screen.getByRole("list", { name: "Summary" });
    expect(summary).toHaveTextContent(/2 passed/);
    expect(summary).toHaveTextContent(/1 failed/);
    expect(screen.getByText(/One check failed/)).toBeInTheDocument();
    const cases = screen.getByRole("table", { name: /Validation cases/ });
    const v3 = within(cases).getByRole("row", { name: /V3/ });
    expect(v3).toHaveTextContent("|error| < 4 SE");
    expect(v3).toHaveTextContent("10.45");
    expect(v3).toHaveTextContent("10.71");
    expect(v3).toHaveTextContent("Fail");
    expect(within(cases).getByRole("row", { name: /V11/ })).toHaveTextContent(/Skipped/);
    expect(screen.getByRole("img", { name: /V7: Goal probability: error against number of paths on log-log axes.*fitted slope -0.50/ })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Benchmarks" })).toHaveTextContent("2.14 s");
    expect(screen.getByRole("table", { name: "Calibration backtest" })).toHaveTextContent("87%");
    expect(screen.queryByTestId("calibration-finding")).toBeNull(); // 87% is inside the 85–95% target
    for (const re of FORBIDDEN_PHRASES) expect(document.body.textContent ?? "").not.toMatch(re);
  });

  // The approved calibration target (D7, gates C1/C2) is 85–95% inside the nominal 90% band.
  it("states plainly when the calibration bands were too narrow", () => {
    const calibration = [
      { model: "lognormal" as const, horizonYears: 10, windows: 43, coverage90: 0.674, note: "n" },
      { model: "bootstrap" as const, horizonYears: 10, windows: 43, coverage90: 0.651, note: "n" },
      { model: "lognormal" as const, horizonYears: 10, windows: 79, coverage90: 0.949, note: "long history" },
    ];
    render(<ReportView report={{ ...REPORT, calibration }} dropped={0} />);
    const finding = screen.getByTestId("calibration-finding");
    expect(finding).toHaveTextContent(/2 of 3 checks landed outside the 85–95% target/);
    expect(finding).toHaveTextContent(/In 2, the band was narrower than history needed: the real outcome fell inside it 65% to 67% of the time/);
    expect(finding).not.toHaveTextContent(/wider/);
    expect(finding.closest(".notice-info")).not.toBeNull();
    expect(screen.getByRole("table", { name: "Calibration backtest" })).toHaveTextContent(/67% \(band too narrow\)/);
    expect(screen.getByRole("table", { name: "Calibration backtest" })).not.toHaveTextContent(/95% \(band too/);
    for (const re of FORBIDDEN_PHRASES) expect(document.body.textContent ?? "").not.toMatch(re);
  });

  it("also states when a band was wider than history needed", () => {
    const calibration = [
      { model: "lognormal" as const, horizonYears: 10, windows: 43, coverage90: 0.791, note: "short history" },
      { model: "lognormal" as const, horizonYears: 10, windows: 79, coverage90: 0.975, note: "long history" },
    ];
    render(<ReportView report={{ ...REPORT, calibration }} dropped={0} />);
    const finding = screen.getByTestId("calibration-finding");
    expect(finding).toHaveTextContent(/2 of 2 checks landed outside the 85–95% target/);
    expect(finding).toHaveTextContent(/In 1, the band was narrower than history needed: the real outcome fell inside it 79% of the time/);
    expect(finding).toHaveTextContent(/In 1, the band was wider than history needed: the real outcome fell inside it 98% of the time/);
    expect(screen.getByRole("table", { name: "Calibration backtest" })).toHaveTextContent(/98% \(band too wide\)/);
  });

  it("says when only calibration checks failed, and that the calculations passed", () => {
    const cases = [
      { id: "V1", name: "Zero volatility", category: "closed-form" as const, status: "pass" as const },
      { id: "C1", name: "Calibration lognormal", category: "calibration" as const, status: "fail" as const },
      { id: "C2", name: "Calibration Student-t", category: "calibration" as const, status: "fail" as const },
    ];
    render(<ReportView report={{ ...REPORT, cases, summary: { passed: 1, failed: 2, skipped: 0 } }} dropped={0} />);
    const summary = screen.getByTestId("failed-summary");
    expect(summary).toHaveTextContent(/Both failed checks are calibration checks \(C1, C2\)/);
    expect(summary).toHaveTextContent(/every check of the calculations themselves passed/);
    expect(summary.closest(".notice-info")).not.toBeNull();
  });

  it("shows the cases 10 per page", async () => {
    const user = userEvent.setup();
    const cases = Array.from({ length: 23 }, (_, i) => ({ id: `V${i + 1}`, name: `Case number ${i + 1}`, category: "closed-form" as const, status: "pass" as const }));
    render(<ReportView report={{ ...REPORT, cases }} dropped={0} />);
    const table = () => screen.getByRole("table", { name: /Validation cases/ });
    expect(within(table()).getAllByRole("row")).toHaveLength(11); // header + 10
    expect(screen.getAllByText("Showing 1–10 of 23")[0]).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Page 3" })[0]!);
    expect(within(table()).getAllByRole("row")).toHaveLength(4); // header + 3
    expect(within(table()).getByRole("row", { name: /V23/ })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Next" })[0]).toBeDisabled();
    await user.click(screen.getAllByRole("button", { name: "Previous" })[0]!);
    expect(within(table()).getByRole("row", { name: /V11/ })).toBeInTheDocument();
  });
});
