// The interface in Turkish: pages render without leftover English sentences, and the beginner
// flow reads in Turkish from the first step to the answer.
import { afterEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { RunRequest, RunResult, ValidationReport } from "../../contracts/types";
import { AppStateProvider } from "../state/AppState";
import { Wizard } from "../pages/Wizard";
import { ResultsView } from "../pages/Results";
import { Landing } from "../pages/Landing";
import { Methodology } from "../pages/Methodology";
import { About } from "../pages/About";
import { ReportView } from "../pages/Validation";
import { createMockSimulation } from "../mocks/simulation";
import { defaultDraft, toRunRequest } from "../wizard/draft";
import { setLang } from "../i18n";
import { FORBIDDEN_PHRASES_TR } from "../lib/wording";

afterEach(() => setLang("en"));

/** English function words that do not occur in Turkish text. */
// Unicode-aware word boundaries: \b treats Turkish letters (ı, ş, ğ, ç) as non-word characters.
const ENGLISH = /(?<!\p{L})(?:the|and|of|your|with|from|this|that|these|which|when|than|into|each|every|would|could|should)(?!\p{L})/iu;

/** Text nodes that still read as English, ignoring code, numbers, model names and file names. */
function englishLeftovers(root: HTMLElement): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || el.closest("code, pre, [data-i18n-skip], .num, svg text")) continue;
    const text = (n.textContent ?? "").trim();
    if (text.length > 3 && ENGLISH.test(text)) out.push(text.slice(0, 100));
  }
  return [...new Set(out)];
}

async function finalResult(request: RunRequest): Promise<RunResult> {
  return createMockSimulation({ roundDelayMs: 0 }).run(request, () => {});
}

describe("Turkish interface", () => {
  it("renders the landing, methodology and about pages in Turkish", () => {
    setLang("tr");
    for (const Page of [Landing, Methodology, About]) {
      const { container, unmount } = render(<Page />);
      expect(englishLeftovers(container)).toEqual([]);
      for (const re of FORBIDDEN_PHRASES_TR) expect(container.textContent ?? "").not.toMatch(re);
      unmount();
    }
  });

  it("renders the first planner step in Turkish", () => {
    setLang("tr");
    const { container } = render(
      <AppStateProvider initialDraft={defaultDraft()}>
        <Wizard />
      </AppStateProvider>,
    );
    expect(screen.getByText("Şu an ne kadar paranız var?")).toBeInTheDocument();
    expect(englishLeftovers(container)).toEqual([]);
  });

  it("states the answer in Turkish, with Turkish number format", async () => {
    setLang("tr");
    const request = { ...toRunRequest(defaultDraft("goal")), pathCount: 10_000, horizonYears: 15, seed: "7", goalAmount: 150_000 };
    const result = { ...(await finalResult(request)), warnings: [] };
    const { container } = render(<ResultsView request={request} result={result} phase="done" error={null} onCancel={() => {}} />);
    const headline = screen.getByTestId("headline");
    expect(headline.querySelector(".figure")?.textContent).toMatch(/^%\d+$|^<%1$|^>%99$/);
    expect(headline).toHaveTextContent(/oranında, simüle edilen yollar 15 yıl içinde .*150\.000.* hedefine ulaşıyor/);
    expect(screen.getByText("Tipik bitiş değeri")).toBeInTheDocument();
    expect(englishLeftovers(container)).toEqual([]);
  });

  it("renders the validation report frame in Turkish", () => {
    setLang("tr");
    const report: ValidationReport = {
      schemaVersion: 1,
      generatedAt: "2026-11-18T02:00:00Z",
      engineVersion: "0.3.0",
      gitCommit: "abc",
      environment: "test",
      summary: { passed: 1, failed: 2, skipped: 0 },
      cases: [
        { id: "V1", name: "Zero volatility: annuity formula", category: "closed-form", status: "pass" },
        { id: "C1", name: "Calibration coverage: lognormal parameter uncertainty", category: "calibration", status: "fail" },
        { id: "C2", name: "Calibration coverage: studentT parameter uncertainty", category: "calibration", status: "fail" },
      ],
      calibration: [
        { model: "lognormal", horizonYears: 10, windows: 43, coverage90: 0.791, note: "n" },
        { model: "lognormal", horizonYears: 10, windows: 79, coverage90: 0.975, note: "n" },
      ],
    };
    const { container } = render(<ReportView report={report} dropped={0} />);
    expect(screen.getByTestId("failed-summary")).toHaveTextContent(/ikisi de kalibrasyon kontrolü \(C1, C2\)/);
    expect(screen.getByTestId("calibration-finding")).toHaveTextContent(/%85–95 hedefinin dışında/);
    expect(screen.getByText("Sıfır oynaklık: anüite formülü")).toBeInTheDocument();
    expect(englishLeftovers(container)).toEqual([]);
  });
});
