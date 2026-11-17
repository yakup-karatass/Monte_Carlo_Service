import { useEffect, useState } from "react";
import type { RunRequest, RunResult, Snapshot } from "../../contracts/types";
import { data } from "../services";
import { formatInt, formatMoney, formatPct } from "../lib/format";
import { MODEL_NAMES } from "../lib/wording";
import { blockLengthText, CaveatList, DevOnlyNotice, licenseLabel } from "../components/DataNotes";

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
        <dt>Models</dt>
        <dd>
          {request.models.map((m) => (m === "replay" ? `${MODEL_NAMES[m]} (stress test)` : MODEL_NAMES[m])).join(", ")}
        </dd>
        {result.studentTDegreesOfFreedom !== undefined && (
          <>
            <dt>Student-t tails</dt>
            <dd data-testid="student-t-dof">
              ν = {result.studentTDegreesOfFreedom} degrees of freedom (fixed, not estimated; a lower ν means fatter tails)
            </dd>
          </>
        )}
        {result.replayWindows !== undefined && (
          <>
            <dt>Replay windows</dt>
            <dd data-testid="replay-windows">
              {formatInt(result.replayWindows)} overlapping {request.horizonYears}-year periods from the data
            </dd>
          </>
        )}
        {result.bootstrapBlockLength && (
          <>
            <dt>Bootstrap blocks</dt>
            <dd data-testid="block-length">{blockLengthText(result.bootstrapBlockLength)}</dd>
          </>
        )}
        <dt>Data</dt>
        <dd>
          {src.kind === "assumptions" && (
            <>
              Your own assumptions:
              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {src.assets.map((a) => (
                  <li key={a.id}>
                    {a.label}: {formatPct(a.expectedAnnualReturn, 1)} expected yearly return, {formatPct(a.annualVolatility, 1)} volatility
                    {a.source ? ` (source: ${a.source})` : " (no source given)"}
                  </li>
                ))}
              </ul>
            </>
          )}
          {src.kind === "snapshot" && (
            <>
              Bundled snapshot {src.snapshotId}
              {snapshot && `, ${snapshot.period.start} to ${snapshot.period.end}`}.
              {snapshot && (
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                  {snapshot.assets.map((a) => (
                    <li key={a.id}>
                      {a.label}: {a.source.name}. License: {a.source.license}
                      {a.licenseStatus ? ` (${licenseLabel(a.licenseStatus)})` : ""}. Retrieved {a.source.retrieved}.
                      {a.source.attribution ? ` ${a.source.attribution}` : ""}
                    </li>
                  ))}
                  {snapshot.inflation && (
                    <li>
                      Inflation: {snapshot.inflation.source.name}. License: {snapshot.inflation.source.license}.
                    </li>
                  )}
                </ul>
              )}
              {snapshot && <CaveatList snapshot={snapshot} />}
            </>
          )}
          {src.kind === "upload" && (
            <>
              Your upload {src.fileName}
              {upload && `, ${upload.period.start} to ${upload.period.end}`}. Checksum{" "}
              <span className="hash">{src.checksumSha256.slice(0, 16)}…</span>. You are responsible for its license. Someone
              opening this scenario without the same file cannot reproduce the result.
            </>
          )}
        </dd>
        <dt>Plan</dt>
        <dd>
          {formatMoney(request.initialAmount, request.currency)} at the start,{" "}
          {request.monthlyContribution < 0
            ? `${formatMoney(-request.monthlyContribution, request.currency)} withdrawn`
            : `${formatMoney(request.monthlyContribution, request.currency)} added`}{" "}
          each month{request.contributionGrowth ? `, rising ${formatPct(request.contributionGrowth, 1)} a year` : ""}, for {request.horizonYears} years.
        </dd>
        <dt>Fees</dt>
        <dd>{formatPct(request.annualFee, 2)} a year, taken monthly</dd>
        <dt>Inflation</dt>
        <dd>
          {!request.inflationAdjusted
            ? "Not taken out: amounts are in future money."
            : request.inflationAnnual !== undefined
              ? `Taken out at a fixed ${formatPct(request.inflationAnnual, 1)} a year: amounts are in today's money.`
              : "Taken out using the inflation series in the data: amounts are in today's money."}
        </dd>
        <dt>Rebalancing</dt>
        <dd>{request.rebalancing === "none" ? "Never" : request.rebalancing === "yearly" ? "Once a year" : "Every month"}</dd>
        <dt>Paths</dt>
        <dd>{formatInt(p.pathCount)} per portfolio and model</dd>
        <dt>Engine</dt>
        <dd>
          Version {p.engineVersion}, spec {p.specVersion}, {p.workers} {p.workers === 1 ? "worker" : "workers"}
        </dd>
        <dt>Seed</dt>
        <dd className="hash">{p.seed}</dd>
        <dt>Fingerprint</dt>
        <dd className="hash" title="SHA-256 of the inputs, seed, engine version and data reference">
          {p.fingerprint}
        </dd>
        <dt>Created</dt>
        <dd>{new Date(p.createdAt).toLocaleString()}</dd>
      </dl>
      <h3>What this ignores</h3>
      <ul className="ignores">
        {IGNORES.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}
