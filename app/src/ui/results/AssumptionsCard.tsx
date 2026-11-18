import { useEffect, useState } from "react";
import type { RunRequest, RunResult, Snapshot } from "../../contracts/types";
import { data } from "../services";
import { formatInt, formatMoney, formatPct } from "../lib/format";
import { MODEL_NAMES } from "../lib/wording";
import { blockLengthText, CaveatList, DevOnlyNotice, licenseLabel } from "../components/DataNotes";
import { t } from "../i18n";

const IGNORES = [
  "Taxes, which depend on your country and account type.",
  "Changes in behavior, such as selling after a fall or pausing contributions.",
  "Regime shifts: the future may not look like the data or assumptions used.",
  "Estimation error: the expected returns and volatilities themselves are uncertain.",
  "Currency risk: all returns are assumed to be in the chosen currency already.",
];

export function AssumptionsCard({ request, result }: { request: RunRequest; result: RunResult }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const src = request.data;
  useEffect(() => {
    if (src.kind !== "snapshot") return;
    let live = true;
    data
      .loadSnapshot(src.snapshotId)
      .then((s) => live && setSnapshot(s))
      .catch(() => live && setSnapshot(null));
    return () => {
      live = false;
    };
  }, [src]);
  const upload = src.kind === "upload" ? data.getUploadedDataset(src.checksumSha256) : undefined;
  const p = result.provenance;

  return (
    <div className="assumptions" data-testid="assumptions">
      {snapshot && <DevOnlyNotice snapshot={snapshot} />}
      <dl>
        <dt>{t("Models")}</dt>
        <dd>
          {request.models.map((m) => (m === "replay" ? t("{model} (stress test)", { model: t(MODEL_NAMES[m]) }) : t(MODEL_NAMES[m]))).join(", ")}
        </dd>
        {result.studentTDegreesOfFreedom !== undefined && (
          <>
            <dt>{t("Student-t tails")}</dt>
            <dd data-testid="student-t-dof">
              ν = {result.studentTDegreesOfFreedom}{" "}{t("degrees of freedom (fixed, not estimated; a lower ν means fatter tails)")}</dd>
          </>
        )}
        {result.replayWindows !== undefined && (
          <>
            <dt>{t("Replay windows")}</dt>
            <dd data-testid="replay-windows">
              {formatInt(result.replayWindows)}{" "}{t("overlapping")}{" "}{request.horizonYears}{t("-year periods from the data")}</dd>
          </>
        )}
        {result.bootstrapBlockLength && (
          <>
            <dt>{t("Bootstrap blocks")}</dt>
            <dd data-testid="block-length">{blockLengthText(result.bootstrapBlockLength)}</dd>
          </>
        )}
        <dt>{t("Data")}</dt>
        <dd>
          {src.kind === "assumptions" && (
            <>{t("Your own assumptions:")}<ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {src.assets.map((a) => (
                  <li key={a.id}>
                    {t(a.label)}: {formatPct(a.expectedAnnualReturn, 1)}{" "}{t("expected yearly return,")}{" "}{formatPct(a.annualVolatility, 1)}{" "}{t("volatility")}{a.source ? ` (source: ${a.source})` : t(" (no source given)")}
                  </li>
                ))}
              </ul>
            </>
          )}
          {src.kind === "snapshot" && (
            <>{t("Bundled snapshot")}{" "}{src.snapshotId}
              {snapshot && `, ${snapshot.period.start} to ${snapshot.period.end}`}.
              {snapshot && (
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                  {snapshot.assets.map((a) => (
                    <li key={a.id}>
                      {t(a.label)}: {a.source.name}{t(". License:")}{" "}{a.source.license}
                      {a.licenseStatus ? ` (${licenseLabel(a.licenseStatus)})` : ""}{t(". Retrieved")}{" "}{a.source.retrieved}.
                      {a.source.attribution ? ` ${a.source.attribution}` : ""}
                    </li>
                  ))}
                  {snapshot.inflation && (
                    <li>{t("Inflation:")}{" "}{snapshot.inflation.source.name}{t(". License:")}{" "}{snapshot.inflation.source.license}.
                    </li>
                  )}
                </ul>
              )}
              {snapshot && <CaveatList snapshot={snapshot} />}
            </>
          )}
          {src.kind === "upload" && (
            <>{t("Your upload")}{" "}{src.fileName}
              {upload && `, ${upload.period.start} to ${upload.period.end}`}{t(". Checksum")}{" "}
              <span className="hash">{src.checksumSha256.slice(0, 16)}…</span>{t(". You are responsible for its license. Someone opening this scenario without the same file cannot reproduce the result.")}</>
          )}
        </dd>
        <dt>{t("Plan")}</dt>
        <dd>
          {formatMoney(request.initialAmount, request.currency)}{" "}{t("at the start,")}{" "}
          {request.monthlyContribution < 0
            ? `${formatMoney(-request.monthlyContribution, request.currency)} withdrawn`
            : `${formatMoney(request.monthlyContribution, request.currency)} added`}{" "}{t("each month")}{request.contributionGrowth ? `, rising ${formatPct(request.contributionGrowth, 1)} a year` : ""}{t(", for")}{" "}{request.horizonYears}{" "}{t("years.")}</dd>
        <dt>{t("Fees")}</dt>
        <dd>{formatPct(request.annualFee, 2)}{" "}{t("a year, taken monthly")}</dd>
        <dt>{t("Inflation")}</dt>
        <dd>
          {!request.inflationAdjusted
            ? t("Not taken out: amounts are in future money.")
            : request.inflationAnnual !== undefined
              ? t("Taken out at a fixed {pct} a year: amounts are in today's money.", { pct: formatPct(request.inflationAnnual, 1) })
              : t("Taken out using the inflation series in the data: amounts are in today's money.")}
        </dd>
        <dt>{t("Rebalancing")}</dt>
        <dd>{request.rebalancing === "none" ? t("Never") : request.rebalancing === "yearly" ? t("Once a year") : t("Every month")}</dd>
        <dt>{t("Paths")}</dt>
        <dd>{formatInt(p.pathCount)}{" "}{t("per portfolio and model")}</dd>
        <dt>{t("Engine")}</dt>
        <dd>{t("Version")}{" "}{p.engineVersion}{t(", spec")}{" "}{p.specVersion}, {p.workers} {p.workers === 1 ? "worker" : "workers"}
        </dd>
        <dt>{t("Seed")}</dt>
        <dd className="hash">{p.seed}</dd>
        <dt>{t("Fingerprint")}</dt>
        <dd className="hash" title={t("SHA-256 of the inputs, seed, engine version and data reference")}>
          {p.fingerprint}
        </dd>
        <dt>{t("Created")}</dt>
        <dd>{new Date(p.createdAt).toLocaleString()}</dd>
      </dl>
      <h3>{t("What this ignores")}</h3>
      <ul className="ignores">
        {IGNORES.map((item) => (
          <li key={item}>{t(item)}</li>
        ))}
      </ul>
    </div>
  );
}
