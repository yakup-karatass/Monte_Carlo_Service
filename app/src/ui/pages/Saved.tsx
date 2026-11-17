import { useCallback, useEffect, useState } from "react";
import type { SavedScenario } from "../../contracts/types";
import { data, scenarioStore } from "../services";
import { useAppState } from "../state/AppState";
import { href, navigate } from "../router";
import { Notice } from "../components/common";
import { formatMoney } from "../lib/format";
import { fromRunRequest } from "../wizard/draft";
import { reconcile } from "../wizard/reconcile";

type Load = { state: "loading" } | { state: "error"; message: string } | { state: "ok"; items: SavedScenario[] };

export function Saved() {
  const { setDraft, startRun } = useAppState();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [persistent, setPersistent] = useState<boolean | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(() => {
    scenarioStore
      .list()
      .then((items) => setLoad({ state: "ok", items }))
      .catch((e: unknown) => setLoad({ state: "error", message: e instanceof Error ? e.message : String(e) }));
  }, []);

  useEffect(() => {
    refresh();
    scenarioStore
      .available()
      .then(setPersistent)
      .catch(() => setPersistent(false));
  }, [refresh]);

  const openInPlanner = async (s: SavedScenario) => {
    let draft = fromRunRequest(s.request);
    const src = s.request.data;
    if (src.kind === "snapshot") {
      try {
        const list = await data.listSnapshots();
        const entry = list.find((e) => e.snapshotId === src.snapshotId);
        if (entry) draft = { ...draft, snapshotAssets: entry.assets };
        else setMessage(`The snapshot ${src.snapshotId} is no longer listed. Choose another data source in the planner.`);
      } catch {
        setMessage("The list of data snapshots could not be loaded.");
      }
    } else if (src.kind === "upload") {
      const ds = data.getUploadedDataset(src.checksumSha256);
      if (ds)
        draft = {
          ...draft,
          upload: {
            fileName: ds.fileName,
            checksumSha256: ds.checksumSha256,
            assets: ds.assets.map((a) => ({ id: a.id, label: a.label })),
            period: ds.period,
            hasInflation: !!ds.inflation,
            warnings: [],
          },
        };
      else setMessage(`This scenario used the file ${src.fileName}. Upload it again in the planner (What you invest in, Advanced) to run it.`);
    }
    setDraft(reconcile(draft));
    navigate("plan");
  };

  const runAgain = (s: SavedScenario) => {
    startRun(s.request);
    navigate("results");
  };

  return (
    <div className="page">
      <div className="wrap">
        <div className="page-head">
          <h1>Saved scenarios</h1>
          <p>
            Scenarios store the inputs and seed, not the results. Running one again recomputes it.
            {persistent === false && " Storage is not available in this browser, so this list lasts until you close the tab."}
          </p>
        </div>
        {message && (
          <div style={{ marginBottom: 16 }}>
            <Notice kind="warn">
              <p>{message}</p>
            </Notice>
          </div>
        )}
        {load.state === "loading" && <p role="status">Loading saved scenarios…</p>}
        {load.state === "error" && (
          <Notice kind="error">
            <p>Saved scenarios could not be read: {load.message}</p>
          </Notice>
        )}
        {load.state === "ok" && load.items.length === 0 && (
          <div className="empty">
            <p>No saved scenarios yet. After a run, use "Save scenario" at the bottom of the results to keep its inputs here.</p>
            <a className="btn btn-primary" href={href("plan")}>
              Plan a simulation
            </a>
          </div>
        )}
        {load.state === "ok" && load.items.length > 0 && (
          <ul className="saved-list">
            {load.items.map((s) => {
              const r = s.request;
              const needsFile = r.data.kind === "upload" && !data.getUploadedDataset(r.data.checksumSha256);
              return (
                <li className="saved-item" key={s.id}>
                  <div>
                    <h2 className="saved-name">{s.name}</h2>
                    <p className="small muted">
                      Saved {new Date(s.savedAt).toLocaleString()}. {r.horizonYears} years,{" "}
                      {r.portfolios.map((p) => p.label).join(", ")}
                      {r.goalAmount !== undefined ? `, goal ${formatMoney(r.goalAmount, r.currency)}` : ""}.
                    </p>
                  </div>
                  <div className="btn-row">
                    <button type="button" className="btn btn-primary" onClick={() => runAgain(s)} disabled={needsFile} aria-describedby={needsFile ? `${s.id}-file` : undefined}>
                      Run again
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={() => void openInPlanner(s)}>
                      Open in planner
                    </button>
                    {confirming === s.id ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => {
                            void scenarioStore.remove(s.id).then(refresh);
                            setConfirming(null);
                          }}
                        >
                          Delete for good
                        </button>
                        <button type="button" className="btn btn-ghost" onClick={() => setConfirming(null)}>
                          Keep it
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-ghost" onClick={() => setConfirming(s.id)} aria-label={`Delete ${s.name}`}>
                        Delete
                      </button>
                    )}
                  </div>
                  {needsFile && (
                    <p className="small muted" id={`${s.id}-file`} style={{ flexBasis: "100%" }}>
                      Needs the file {r.data.kind === "upload" ? r.data.fileName : ""}. Open it in the planner and upload the file again.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
