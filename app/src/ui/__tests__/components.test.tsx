import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RunRequest, RunResult } from "../../contracts/types";
import { AppStateProvider } from "../state/AppState";
import { Wizard } from "../pages/Wizard";
import { Results, ResultsView } from "../pages/Results";
import { Landing } from "../pages/Landing";
import { Methodology } from "../pages/Methodology";
import { About } from "../pages/About";
import { Saved } from "../pages/Saved";
import { Validation } from "../pages/Validation";
import { createMockSimulation } from "../mocks/simulation";
import { defaultDraft, toRunRequest } from "../wizard/draft";
import { DISCLAIMER, FORBIDDEN_PHRASES } from "../lib/wording";

function renderWizard() {
  return render(
    <AppStateProvider initialDraft={defaultDraft()}>
      <Wizard />
    </AppStateProvider>,
  );
}

async function finalResult(request: RunRequest): Promise<RunResult> {
  return createMockSimulation({ roundDelayMs: 0 }).run(request, () => {});
}

describe("Wizard", () => {
  it("shows an error summary and inline error when the plan step is invalid", async () => {
    const user = userEvent.setup();
    renderWizard();
    const goal = screen.getByLabelText("What amount do you want to reach?");
    await user.clear(goal);
    await user.click(screen.getByRole("button", { name: /continue to what you invest in/i }));
    const summary = screen.getByRole("alert");
    expect(summary).toHaveTextContent("One thing to fix before you continue");
    expect(summary).toHaveTextContent("Enter the amount you want to reach.");
    expect(goal).toHaveAttribute("aria-invalid", "true");
    // still on step 1
    expect(screen.getByRole("heading", { level: 2, name: /your plan/i })).toBeInTheDocument();
  });

  it("tracks the weight sum live and blocks until it is 100%", async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.click(screen.getByRole("button", { name: "What you invest in" }));
    const portfolios = screen.getAllByRole("region")[0]!;
    const equity = document.getElementById("portfolio-0-equity") as HTMLInputElement;
    await user.clear(equity);
    await user.type(equity, "50");
    expect(screen.getByTestId("sum-0")).toHaveTextContent("Adds up to 90%. It must be 100%.");
    await user.click(within(portfolios).getByRole("button", { name: "Scale to 100%" }));
    expect(screen.getByTestId("sum-0")).toHaveTextContent("Adds up to 100%");
    await user.click(screen.getByRole("button", { name: /continue to review and run/i }));
    expect(screen.getByRole("heading", { level: 2, name: /review and run/i })).toBeInTheDocument();
  });

  it("warns about implausible assumptions without blocking", async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.click(screen.getByRole("button", { name: "What you invest in" }));
    const ret = screen.getAllByLabelText(/Expected return/)[0]!;
    await user.clear(ret);
    await user.type(ret, "25");
    expect(screen.getByText(/Above 12% a year is high/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /continue to review and run/i }));
    expect(screen.getByRole("heading", { level: 2, name: /review and run/i })).toBeInTheDocument();
  });

  it("disables the bootstrap model when only assumptions are entered", async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.click(screen.getByRole("button", { name: "What you invest in" }));
    expect(screen.getByRole("checkbox", { name: /historical bootstrap/i })).toBeDisabled();
  });
});

describe("Results", () => {
  it("shows the disclaimer even before any run", () => {
    render(
      <AppStateProvider>
        <Results />
      </AppStateProvider>,
    );
    expect(screen.getByTestId("disclaimer")).toHaveTextContent(DISCLAIMER);
  });

  it("states the headline in plain words with its interval and the disclaimer", async () => {
    const request = { ...toRunRequest(defaultDraft("goal")), pathCount: 10_000, horizonYears: 10, seed: "7" };
    const result = await finalResult(request);
    render(<ResultsView request={request} result={result} phase="done" error={null} onCancel={() => {}} />);
    const h = screen.getByTestId("headline");
    expect(h).toHaveTextContent(/%of simulated paths reach .*150\W?000 within 10 years, under these assumptions\./);
    expect(screen.getByText(/The simulation puts this between/)).toBeInTheDocument();
    expect(screen.getAllByText(/covers simulation error only/).length).toBeGreaterThan(0);
    expect(screen.getAllByTestId("disclaimer").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Final result")).toBeInTheDocument();
    expect(screen.getByTestId("assumptions")).toHaveTextContent(result.provenance.fingerprint);
    expect(screen.getByRole("img", { name: /out of 100 simulated futures reach the goal/ })).toBeInTheDocument();
  });

  it("explains the Student-t model in an information note, not a warning", async () => {
    const request = { ...toRunRequest(defaultDraft("goal")), pathCount: 10_000, horizonYears: 10, seed: "7" };
    const base = await finalResult(request);
    const withT: RunResult = { ...base, studentTDegreesOfFreedom: 5, warnings: [] };
    const { container, rerender } = render(<ResultsView request={request} result={withT} phase="done" error={null} onCancel={() => {}} />);
    const note = screen.getByTestId("student-t-info");
    expect(note.querySelector(".notice-info")).not.toBeNull();
    expect(note.querySelector(".notice-warn")).toBeNull();
    expect(note).toHaveTextContent("How we calculated this.");
    expect(note).toHaveTextContent("ν = 5");
    expect(container.querySelectorAll(".notice-warn")).toHaveLength(0);
    expect(note.closest("details")).toBeNull(); // visible without opening "Show details"
    for (const phrase of FORBIDDEN_PHRASES) expect(note.textContent!).not.toMatch(phrase);
    rerender(<ResultsView request={request} result={{ ...base, studentTDegreesOfFreedom: undefined, warnings: [] }} phase="done" error={null} onCancel={() => {}} />);
    expect(screen.queryByTestId("student-t-info")).toBeNull();
  });

  it("keeps the answer-first order, rounds the headline to whole percent, and folds extra warnings into details", async () => {
    const request = { ...toRunRequest(defaultDraft("goal")), pathCount: 10_000, horizonYears: 10, seed: "7" };
    const initial = await finalResult(request);
    const result: RunResult = { ...initial, warnings: ["First data caveat.", "Second data caveat."] };
    const { container } = render(<ResultsView request={request} result={result} phase="done" error={null} onCancel={() => {}} />);
    const headline = screen.getByTestId("headline");
    expect(headline.querySelector(".figure")?.textContent).toMatch(/^(?:<1|\d+)%$/);

    const cards = container.querySelector(".answer-cards")!;
    const levers = container.querySelector('[data-testid="levers"]')!;
    const fan = container.querySelector("#fan-title")!;
    const details = container.querySelector("details.show-details")!;
    expect(cards.compareDocumentPosition(levers) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(levers.compareDocumentPosition(fan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(fan.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("First data caveat.").closest("details")).toBeNull();
    expect(screen.getByText("Second data caveat.").closest("details")).toBe(details);
    expect(details).not.toHaveAttribute("open");
  });

  it("labels interim results and offers to stop the run", async () => {
    const request = { ...toRunRequest(defaultDraft("goal")), pathCount: 10_000, horizonYears: 5 };
    const final = await finalResult(request);
    const interim: RunResult = { ...final, status: "interim", pathsDone: 3000 };
    render(<ResultsView request={request} result={interim} phase="running" error={null} onCancel={() => {}} />);
    expect(screen.getByText("Interim result, still running")).toBeInTheDocument();
    expect(screen.getByTestId("path-counter")).toHaveTextContent(/3\W?000 of 10\W?000 paths/);
    expect(screen.getByRole("button", { name: /stop the run/i })).toBeInTheDocument();
    expect(screen.getByText(/^So far, the simulation/)).toBeInTheDocument();
  });

  it("ranks portfolios side by side", async () => {
    const request = { ...toRunRequest(defaultDraft("compare")), goalAmount: 150000, pathCount: 10_000, horizonYears: 10 };
    const result = await finalResult(request);
    render(<ResultsView request={request} result={result} phase="done" error={null} onCancel={() => {}} />);
    const table = screen.getByRole("table", { name: /portfolios ordered by/i });
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    await userEvent.setup().selectOptions(screen.getByLabelText("Order by"), "drawdown");
    expect(screen.getByRole("table", { name: /smallest typical fall/i })).toBeInTheDocument();
  });
});

describe("copy rules", () => {
  it("no page uses advice or certainty wording", async () => {
    const request = { ...toRunRequest(defaultDraft("compare")), goalAmount: 150000, pathCount: 10_000, horizonYears: 10 };
    const result = await finalResult(request);
    const pages = [
      <Landing key="l" />,
      <Methodology key="m" />,
      <About key="a" />,
      <Validation key="v" />,
      <AppStateProvider key="w">
        <Wizard />
      </AppStateProvider>,
      <AppStateProvider key="s">
        <Saved />
      </AppStateProvider>,
      <ResultsView key="r" request={request} result={result} phase="done" error={null} onCancel={() => {}} />,
    ];
    for (const page of pages) {
      const { container, unmount } = render(page);
      const text = container.textContent ?? "";
      for (const re of FORBIDDEN_PHRASES) expect(text, `${re} found`).not.toMatch(re);
      unmount();
    }
  });
});
