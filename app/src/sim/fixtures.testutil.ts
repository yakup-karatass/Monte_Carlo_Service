// Shared test fixtures for the simulation layer (not shipped).
import type { DataApi, RunRequest, Snapshot, UploadedDataset } from "../contracts/types";

const license = { name: "Test", url: "https://example.org", retrieved: "2026-11-17", license: "CC0" };

/** Three months, two assets, with inflation. */
export const SNAPSHOT: Snapshot = {
  snapshotId: "snap-1",
  createdAt: "2026-11-17",
  frequency: "monthly",
  period: { start: "2000-01", end: "2000-03" },
  months: ["2000-01", "2000-02", "2000-03"],
  assets: [
    { id: "eq", label: "Equities", source: license, transform: "", returns: [0.01, -0.02, 0.03] },
    { id: "bd", label: "Bonds", source: license, transform: "", returns: [0.002, 0.001, 0.003] },
  ],
  inflation: { source: license, values: [0.001, 0.002, 0.0015] },
  checksumSha256: "0".repeat(64),
};

/** A DataApi serving `snapshots` (default: SNAPSHOT) and the given uploads. */
export function fakeDataApi(uploads: Record<string, UploadedDataset> = {}, snapshots: Snapshot[] = [SNAPSHOT]): DataApi {
  return {
    listSnapshots: async () => [],
    loadSnapshot: async (id) => {
      const found = snapshots.find((s) => s.snapshotId === id);
      if (!found) throw new Error(`no snapshot ${id}`);
      return found;
    },
    parseReturnsCsv: async () => {
      throw new Error("not used");
    },
    getUploadedDataset: (checksum) => uploads[checksum],
    loadPresets: async () => {
      throw new Error("not used");
    },
  };
}

export function validRequest(overrides: Partial<RunRequest> = {}): RunRequest {
  return {
    template: "goal",
    currency: "EUR",
    horizonYears: 20,
    initialAmount: 10_000,
    monthlyContribution: 300,
    goalAmount: 150_000,
    inflationAdjusted: true,
    inflationAnnual: 0.02,
    annualFee: 0.003,
    rebalancing: "yearly",
    portfolios: [{ id: "p1", label: "Balanced", weights: { eq: 0.6, bd: 0.4 } }],
    models: ["lognormal"],
    pathCount: 100_000,
    data: {
      kind: "assumptions",
      assets: [
        { id: "eq", label: "Equities", expectedAnnualReturn: 0.07, annualVolatility: 0.16 },
        { id: "bd", label: "Bonds", expectedAnnualReturn: 0.03, annualVolatility: 0.06 },
      ],
      correlation: [
        [1, 0.2],
        [0.2, 1],
      ],
    },
    ...overrides,
  };
}
