// App-wide state: the wizard draft, the current run and its latest result.
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import type { RunRequest, RunResult } from "../../contracts/types";
import { simulation } from "../services";
import { defaultDraft, type WizardDraft } from "../wizard/draft";

export type RunPhase = "idle" | "running" | "done" | "cancelled" | "error";

interface RunState {
  phase: RunPhase;
  request: RunRequest | null;
  result: RunResult | null;
  error: string | null;
  startedAt: number | null;
}

interface AppState {
  draft: WizardDraft;
  setDraft: (update: WizardDraft | ((d: WizardDraft) => WizardDraft)) => void;
  run: RunState;
  startRun: (request: RunRequest) => void;
  cancelRun: () => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppStateProvider({ children, initialDraft }: { children: ReactNode; initialDraft?: WizardDraft }) {
  const [draft, setDraft] = useState<WizardDraft>(() => initialDraft ?? defaultDraft("goal"));
  const [run, setRun] = useState<RunState>({ phase: "idle", request: null, result: null, error: null, startedAt: null });
  const controller = useRef<AbortController | null>(null);
  const runId = useRef(0);

  const startRun = useCallback((request: RunRequest) => {
    controller.current?.abort();
    const ac = new AbortController();
    controller.current = ac;
    const id = ++runId.current;
    setRun({ phase: "running", request, result: null, error: null, startedAt: Date.now() });
    simulation
      .run(
        request,
        (result) => {
          if (runId.current !== id) return;
          setRun((s) => ({ ...s, result }));
        },
        ac.signal,
      )
      .then((result) => {
        if (runId.current !== id) return;
        setRun((s) => ({ ...s, result, phase: result.status === "cancelled" ? "cancelled" : "done" }));
      })
      .catch((err: unknown) => {
        if (runId.current !== id) return;
        if (ac.signal.aborted) {
          setRun((s) => ({ ...s, phase: "cancelled" }));
          return;
        }
        setRun((s) => ({ ...s, phase: "error", error: err instanceof Error ? err.message : String(err) }));
      });
  }, []);

  const cancelRun = useCallback(() => {
    controller.current?.abort();
  }, []);

  const value = useMemo(() => ({ draft, setDraft, run, startRun, cancelRun }), [draft, run, startRun, cancelRun]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppState(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAppState must be used inside AppStateProvider");
  return v;
}
