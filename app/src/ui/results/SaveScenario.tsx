import { useEffect, useState, type FormEvent } from "react";
import type { RunRequest } from "../../contracts/types";
import { scenarioStore } from "../services";
import { href } from "../router";
import { t } from "../i18n";

export function SaveScenario({ request, fingerprint }: { request: RunRequest; fingerprint: string }) {
  const [name, setName] = useState(() => `Plan, ${new Date().toLocaleDateString()}`);
  const [state, setState] = useState<{ kind: "idle" | "saving" | "saved" | "error"; message?: string }>({ kind: "idle" });
  const [persistent, setPersistent] = useState<boolean | null>(null);

  useEffect(() => {
    scenarioStore
      .available()
      .then(setPersistent)
      .catch(() => setPersistent(false));
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setState({ kind: "error", message: "Give the scenario a name." });
      return;
    }
    setState({ kind: "saving" });
    try {
      await scenarioStore.save(name.trim(), request, fingerprint);
      setState({ kind: "saved" });
    } catch (err) {
      setState({ kind: "error", message: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <form onSubmit={submit} style={{ marginTop: 20 }} noValidate>
      <div className="field" style={{ maxWidth: 520 }}>
        <label htmlFor="scenario-name">{t("Save these inputs as a scenario")}</label>
        <p className="hint" id="scenario-hint">
          {persistent === false
            ? t("Storage is not available in this browser, so saved scenarios last until you close this tab.")
            : t("Saved in this browser only. Results are not stored; they are recomputed from the inputs and seed.")}
        </p>
        <div className="btn-row" style={{ flexWrap: "nowrap" }}>
          <input
            id="scenario-name"
            className="input"
            aria-describedby="scenario-hint"
            aria-invalid={state.kind === "error" ? true : undefined}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (state.kind !== "idle") setState({ kind: "idle" });
            }}
          />
          <button type="submit" className="btn btn-secondary" disabled={state.kind === "saving"}>{t("Save scenario")}</button>
        </div>
        <p role="status" className="small" style={{ margin: 0, minHeight: "1.5em" }}>
          {state.kind === "saved" && (
            <>{t("Scenario saved.")}{" "}<a href={href("saved")}>{t("See saved scenarios")}</a>
            </>
          )}
          {state.kind === "error" && <span className="field-error">{state.message}</span>}
        </p>
      </div>
    </form>
  );
}
