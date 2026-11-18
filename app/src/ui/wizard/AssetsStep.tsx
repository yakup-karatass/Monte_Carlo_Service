import { useEffect, useState, type DragEvent } from "react";
import type { Snapshot, SnapshotManifestEntry } from "../../contracts/types";
import { data } from "../services";
import { Field, Icon, Notice, Term } from "../components/common";
import { CaveatList, DevOnlyNotice, licenseLabel } from "../components/DataNotes";
import { MAX_ASSETS, type DataMode } from "./draft";
import { addAsset, reconcile, removeAsset, setCorrelation } from "./reconcile";
import type { StepProps } from "./types";
import { t } from "../i18n";

const MODES: Array<{ id: DataMode; title: string; desc: string }> = [
  { id: "preset", title: "Simple ranges", desc: "Cautious, middle or hopeful numbers for stocks, bonds and cash, based on long US history. The easiest start." },
  { id: "assumptions", title: "My own numbers", desc: "Expected yearly return and volatility for each asset. Works for any market." },
  { id: "snapshot", title: "Real US history", desc: "Monthly returns from a data snapshot shipped with the site, with its source and license." },
  { id: "upload", title: "Upload a CSV of returns", desc: "Your own monthly return history. Read in your browser only, never uploaded." },
];

/** The "where do the return numbers come from" choice, inside the wizard's Advanced section. */
export function AssetsStep(props: StepProps) {
  const { draft, update } = props;
  return (
    <div className="step-body">
      <fieldset className="choice-group">
        <legend>{t("Where the return numbers come from")}</legend>
        <div className="choices">
          {MODES.map((m) => (
            <label className="choice" key={m.id}>
              <input
                type="radio"
                name="dataMode"
                value={m.id}
                checked={draft.dataMode === m.id}
                onChange={() => update((d) => reconcile({ ...d, dataMode: m.id }))}
              />
              <span>
                <strong>{t(m.title)}</strong>
                <span className="desc">{t(m.desc)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {draft.dataMode === "assumptions" && <AssumptionsEditor {...props} />}
      {draft.dataMode === "snapshot" && <SnapshotPicker {...props} />}
      {draft.dataMode === "upload" && <CsvUpload {...props} />}
    </div>
  );
}

function AssumptionsEditor({ draft, update, errors, warnings, show }: StepProps) {
  const err = (k: string) => (show ? errors[k] : undefined);
  return (
    <>
      <Notice kind="info">
        <p>{t("The starting rows are round placeholders to show the format, not forecasts. Replace them with numbers from a source you trust, for example the long-term capital market assumptions that large asset managers publish, and note the source. Results are only as good as these inputs.")}</p>
      </Notice>
      <div className="editor">
        <div className="editor-head">
          <h3>{t("Assets")}</h3>
          <span className="small muted">
            {draft.assets.length}{" "}{t("of")}{" "}{MAX_ASSETS}
          </span>
        </div>
        {draft.assets.map((a, i) => (
          <div className="asset-row" key={a.id}>
            <Field id={`asset-${i}-label`} label={t("Name")} error={err(`asset-${i}-label`)}>
              {(aria) => (
                <input
                  className="input"
                  autoComplete="off"
                  {...aria}
                  value={a.label}
                  onChange={(e) =>
                    update((d) => ({ ...d, assets: d.assets.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) }))
                  }
                />
              )}
            </Field>
            <Field
              id={`asset-${i}-return`}
              label={t("Expected return")}
              hint={t("Average per year, before fees")}
              error={err(`asset-${i}-return`)}
              warning={warnings[`asset-${i}-return`]}
            >
              {(aria) => (
                <div className="input-affix">
                  <input
                    className="input"
                    inputMode="decimal"
                    autoComplete="off"
                    {...aria}
                    value={a.expectedReturnPct}
                    onChange={(e) =>
                      update((d) => ({
                        ...d,
                        assets: d.assets.map((x, j) => (j === i ? { ...x, expectedReturnPct: e.target.value } : x)),
                      }))
                    }
                  />
                  <span className="affix">{t("% / yr")}</span>
                </div>
              )}
            </Field>
            <Field
              id={`asset-${i}-vol`}
              label={
                <Term explain={t("Volatility is the standard deviation of yearly returns: how far a typical year lands from the average. Higher means a bumpier ride.")}>{t("Volatility")}</Term>
              }
              hint={t("How much a year varies")}
              error={err(`asset-${i}-vol`)}
              warning={warnings[`asset-${i}-vol`]}
            >
              {(aria) => (
                <div className="input-affix">
                  <input
                    className="input"
                    inputMode="decimal"
                    autoComplete="off"
                    {...aria}
                    value={a.volatilityPct}
                    onChange={(e) =>
                      update((d) => ({
                        ...d,
                        assets: d.assets.map((x, j) => (j === i ? { ...x, volatilityPct: e.target.value } : x)),
                      }))
                    }
                  />
                  <span className="affix">{t("% / yr")}</span>
                </div>
              )}
            </Field>
            <div className="asset-source">
              <Field id={`asset-${i}-source`} label={t("Source (optional)")} hint={t("A link or note about where the numbers come from")}>
                {(aria) => (
                  <input
                    className="input"
                    autoComplete="off"
                    {...aria}
                    value={a.source}
                    onChange={(e) =>
                      update((d) => ({ ...d, assets: d.assets.map((x, j) => (j === i ? { ...x, source: e.target.value } : x)) }))
                    }
                  />
                )}
              </Field>
            </div>
            <button
              type="button"
              className="btn btn-ghost remove"
              disabled={draft.assets.length <= 1}
              onClick={() => update((d) => removeAsset(d, i))}
              aria-label={`Remove ${a.label || `asset ${i + 1}`}`}
            >
              <Icon name="trash" />{" "}{t("Remove")}</button>
          </div>
        ))}
        {show && errors.assets && <p className="field-error">{errors.assets}</p>}
        <div className="btn-row" style={{ marginTop: 8 }}>
          <button type="button" className="btn btn-secondary" disabled={draft.assets.length >= MAX_ASSETS} onClick={() => update(addAsset)}>
            <Icon name="plus" />{" "}{t("Add an asset")}</button>
        </div>
      </div>
      {draft.assets.length >= 2 && <CorrelationEditor draft={draft} update={update} error={show ? errors.correlation : undefined} />}
    </>
  );
}

function CorrelationEditor({ draft, update, error }: { draft: StepProps["draft"]; update: StepProps["update"]; error?: string }) {
  const n = draft.assets.length;
  return (
    <div className="editor">
      <div className="editor-head">
        <h3>{t("How the assets move together (")}<Term explain={t("Correlation runs from -1 to 1. 1 means two assets always move in the same direction, 0 means unrelated, -1 means opposite. It is applied to monthly log returns, an approximation documented on the Methodology page.")}>{t("correlation")}</Term>
          )
        </h3>
      </div>
      <p className="small muted">{t("From -1 (opposite) to 1 (together). Use 0 if you have no estimate.")}</p>
      <div className="scroll-x">
        <table className="corr-table">
          <thead>
            <tr>
              <td />
              {draft.assets.map((a) => (
                <th scope="col" key={a.id}>
                  {a.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {draft.assets.map((a, i) => (
              <tr key={a.id}>
                <th scope="row">{t(a.label)}</th>
                {draft.assets.map((b, j) =>
                  i === j ? (
                    <td key={b.id} className="diag">
                      1
                    </td>
                  ) : j < i ? (
                    <td key={b.id} className="diag" aria-label={t("same as {b} with {a}", { a: t(a.label), b: t(b.label) })}>
                      {draft.correlation[i]?.[j] ?? "0"}
                    </td>
                  ) : (
                    <td key={b.id}>
                      <input
                        className="input"
                        inputMode="decimal"
                        aria-label={t("Correlation between {a} and {b}", { a: t(a.label), b: t(b.label) })}
                        aria-invalid={error ? true : undefined}
                        value={draft.correlation[i]?.[j] ?? "0"}
                        onChange={(e) => update((d) => setCorrelation(d, i, j, e.target.value))}
                      />
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {n > 0 && error && (
        <p className="field-error" id="correlation">
          <Icon name="alert" size={16} />
          {error}
        </p>
      )}
    </div>
  );
}

type Load<T> = { state: "loading" } | { state: "error"; message: string } | { state: "ok"; value: T };

function SnapshotPicker({ draft, update, errors, show }: StepProps) {
  const [list, setList] = useState<Load<SnapshotManifestEntry[]>>({ state: "loading" });
  const [detail, setDetail] = useState<Snapshot | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setList({ state: "loading" });
    data
      .listSnapshots()
      .then((v) => live && setList({ state: "ok", value: v }))
      .catch((e: unknown) => live && setList({ state: "error", message: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (!draft.snapshotId) return setDetail(null);
    let live = true;
    data
      .loadSnapshot(draft.snapshotId)
      .then((s) => {
        if (!live) return;
        setDetail(s);
        update((d) => (d.snapshotId === s.snapshotId ? { ...d, snapshotHasInflation: !!s.inflation } : d));
      })
      .catch(() => live && setDetail(null));
    return () => {
      live = false;
    };
  }, [draft.snapshotId, update]);

  // Pick the default snapshot (the longest history, 1926-2025) when none is chosen yet.
  useEffect(() => {
    if (list.state !== "ok" || draft.snapshotId) return;
    const current = list.value.filter((e) => e.status === "current");
    const def = current.find((e) => e.isDefault) ?? current[0];
    if (def)
      update((d) => (d.snapshotId ? d : reconcile({ ...d, snapshotId: def.snapshotId, snapshotAssets: def.assets, snapshotHasInflation: false })));
  }, [list, draft.snapshotId, update]);

  if (list.state === "loading") return <p className="muted" role="status">{t("Loading the list of data snapshots…")}</p>;
  if (list.state === "error")
    return (
      <Notice kind="error">
        <p>{t("The list of data snapshots could not be loaded:")}{" "}{list.message}</p>
        <button type="button" className="btn btn-secondary" style={{ marginTop: 8 }} onClick={() => setAttempt((a) => a + 1)}>{t("Try again")}</button>
      </Notice>
    );
  const entries = list.value.filter((e) => e.status === "current" || e.snapshotId === draft.snapshotId);
  if (entries.length === 0)
    return (
      <Notice kind="info">
        <p>{t("No bundled snapshots are available yet. Enter your own assumptions or upload a CSV instead.")}</p>
      </Notice>
    );
  return (
    <>
      <fieldset className="choice-group" id="snapshot">
        <legend>{t("Choose a data snapshot")}</legend>
        <div className="choices">
          {entries.map((e) => (
            <label className="choice" key={e.snapshotId}>
              <input
                type="radio"
                name="snapshot"
                value={e.snapshotId}
                checked={draft.snapshotId === e.snapshotId}
                onChange={() =>
                  update((d) => reconcile({ ...d, snapshotId: e.snapshotId, snapshotAssets: e.assets, snapshotHasInflation: false }))
                }
              />
              <span>
                <strong>
                  {e.period.start}{" "}{t("to")}{" "}{e.period.end}
                  {e.isDefault && <span className="tag">{t("Default")}</span>}
                </strong>
                <span className="desc">{e.assets.map((a) => a.label).join(", ")}</span>
                <span className="desc">{e.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {show && errors.snapshot && <p className="field-error">{errors.snapshot}</p>}
      {detail && <DevOnlyNotice snapshot={detail} />}
      {detail && (
        <div className="editor">
          <h3>{t("Sources and licenses")}</h3>
          <ul className="small" style={{ paddingLeft: 20, margin: 0 }}>
            {detail.assets.map((a) => (
              <li key={a.id}>
                {t(a.label)}: {a.source.name}, {a.source.license}
                {a.licenseStatus && (
                  <>
                    {" "}
                    <span className={`tag${a.licenseStatus === "development-only" ? " tag-warn" : ""}`}>{licenseLabel(a.licenseStatus)}</span>
                  </>
                )}
                {a.source.attribution ? `. ${a.source.attribution}` : ""}
              </li>
            ))}
            {detail.inflation && <li>{t("Inflation:")}{" "}{detail.inflation.source.name}, {detail.inflation.source.license}</li>}
          </ul>
          <CaveatList snapshot={detail} />
        </div>
      )}
    </>
  );
}

function CsvUpload({ draft, update, errors, warnings, show }: StepProps) {
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "error"; message?: string }>({ kind: "idle" });
  const [drag, setDrag] = useState(false);

  const handle = async (file: File | undefined) => {
    if (!file) return;
    setStatus({ kind: "busy" });
    try {
      const { dataset, warnings: w } = await data.parseReturnsCsv(file, file.name);
      update((d) =>
        reconcile({
          ...d,
          upload: {
            fileName: dataset.fileName,
            checksumSha256: dataset.checksumSha256,
            assets: dataset.assets.map((a) => ({ id: a.id, label: a.label })),
            period: dataset.period,
            hasInflation: !!dataset.inflation,
            warnings: w,
          },
        }),
      );
      setStatus({ kind: "idle" });
    } catch (e) {
      setStatus({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDrag(false);
    void handle(e.dataTransfer.files[0]);
  };

  return (
    <>
      <div
        className={`dropzone${drag ? " drag" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={onDrop}
      >
        <p style={{ margin: "0 auto 12px" }}>{t("A file with a")}{" "}<code>{t("date")}</code>{" "}{t("column (YYYY-MM) and one column of monthly returns per asset, as decimals. An optional")}{" "}<code>{t("inflation")}</code>{" "}{t("column is used for real returns.")}</p>
        <label className="btn btn-secondary" htmlFor="upload">
          <Icon name="upload" />{" "}{t("Choose a CSV file")}</label>
        <input
          id="upload"
          className="visually-hidden"
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => void handle(e.target.files?.[0])}
        />
        <p className="small muted" style={{ margin: "12px auto 0" }}>{t("Or drop it here. The file is read in this browser tab and never leaves your device.")}</p>
      </div>
      <pre aria-label={t("Example file")}>{`date,global_equity,bonds,inflation
2005-01,0.0123,-0.0031,0.0018
2005-02,-0.0210,0.0042,0.0021`}</pre>
      {status.kind === "busy" && <p role="status">{t("Reading the file…")}</p>}
      {status.kind === "error" && (
        <Notice kind="error">
          <p>{status.message}</p>
        </Notice>
      )}
      {show && errors.upload && !draft.upload && <p className="field-error">{errors.upload}</p>}
      {draft.upload && (
        <div className="editor" role="status">
          <h3>{draft.upload.fileName}</h3>
          <p className="small" style={{ margin: 0 }}>
            {draft.upload.period.start}{" "}{t("to")}{" "}{draft.upload.period.end}{t(". Assets:")}{" "}{draft.upload.assets.map((a) => a.label).join(", ")}.
            {draft.upload.hasInflation ? t(" Includes an inflation column.") : t(" No inflation column.")}
          </p>
          <p className="small muted" style={{ margin: "6px 0 0" }}>{t("You are responsible for the license of data you upload. Checksum")}{" "}{draft.upload.checksumSha256.slice(0, 12)}…
          </p>
          {Object.entries(warnings)
            .filter(([k]) => k.startsWith("upload-"))
            .map(([k, msg]) => (
              <p className="field-warn" key={k} style={{ marginTop: 8 }}>
                {msg}
              </p>
            ))}
        </div>
      )}
    </>
  );
}
