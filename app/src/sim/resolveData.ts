// Resolves a request's DataSource through the data module (DataApi) into numbers the
// spec builder can use: either user assumptions or a month × asset return history.
import type { AssumptionAsset, DataApi, DataSource, Snapshot } from "../contracts/types";

export type ResolvedData =
  | { kind: "assumptions"; assetIds: string[]; assets: AssumptionAsset[]; correlation: number[][] }
  | {
      kind: "history";
      /** Snapshot id or uploaded file name, for messages. */
      label: string;
      assetIds: string[];
      /** Monthly nominal simple returns, [month][asset]. */
      returns: number[][];
      inflation: number[] | undefined;
      period: { start: string; end: string };
      /** Data caveats per asset id (SnapshotAsset.caveats), with the asset label. */
      caveats?: Record<string, { label: string; caveats: string[] }>;
    };

export async function resolveData(source: DataSource, dataApi: DataApi): Promise<ResolvedData> {
  switch (source.kind) {
    case "assumptions":
      return { kind: "assumptions", assetIds: source.assets.map((a) => a.id), assets: source.assets, correlation: source.correlation };
    case "snapshot":
      return fromDataset(await dataApi.loadSnapshot(source.snapshotId), source.snapshotId);
    case "upload": {
      const dataset = dataApi.getUploadedDataset(source.checksumSha256);
      if (!dataset) {
        throw new Error(`The uploaded file "${source.fileName}" is no longer available in this session; upload it again.`);
      }
      return fromDataset(dataset, source.fileName);
    }
    default: {
      const unknown: never = source;
      throw new Error(`Unknown data source ${JSON.stringify(unknown)}`);
    }
  }
}

function fromDataset(d: Snapshot, label: string): ResolvedData {
  return {
    kind: "history",
    label,
    assetIds: d.assets.map((a) => a.id),
    returns: d.months.map((_, t) => d.assets.map((a) => a.returns[t]!)),
    inflation: d.inflation?.values,
    period: d.period,
    caveats: Object.fromEntries(
      d.assets.filter((a) => a.caveats && a.caveats.length > 0).map((a) => [a.id, { label: a.label, caveats: a.caveats! }]),
    ),
  };
}
