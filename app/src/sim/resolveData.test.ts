// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { UploadedDataset } from "../contracts/types";
import { SNAPSHOT, fakeDataApi } from "./fixtures.testutil";
import { resolveData } from "./resolveData";

describe("resolveData", () => {
  it("turns a snapshot into a month × asset return matrix with inflation", async () => {
    const r = await resolveData({ kind: "snapshot", snapshotId: "snap-1" }, fakeDataApi());
    if (r.kind !== "history") throw new Error("expected history");
    expect(r.assetIds).toEqual(["eq", "bd"]);
    expect(r.returns).toEqual([
      [0.01, 0.002],
      [-0.02, 0.001],
      [0.03, 0.003],
    ]);
    expect(r.inflation).toEqual([0.001, 0.002, 0.0015]);
    expect(r.period).toEqual({ start: "2000-01", end: "2000-03" });
  });

  it("finds an uploaded dataset by checksum", async () => {
    const upload: UploadedDataset = { ...SNAPSHOT, inflation: undefined, fileName: "mine.csv", checksumSha256: "a".repeat(64) };
    const r = await resolveData({ kind: "upload", fileName: "mine.csv", checksumSha256: "a".repeat(64) }, fakeDataApi({ ["a".repeat(64)]: upload }));
    if (r.kind !== "history") throw new Error("expected history");
    expect(r.inflation).toBeUndefined();
    expect(r.label).toBe("mine.csv");
  });

  it("explains when an upload is no longer in memory", async () => {
    await expect(
      resolveData({ kind: "upload", fileName: "gone.csv", checksumSha256: "b".repeat(64) }, fakeDataApi()),
    ).rejects.toThrow(/gone\.csv.*upload it again/);
  });

  it("passes assumptions through", async () => {
    const source = {
      kind: "assumptions" as const,
      assets: [{ id: "eq", label: "Eq", expectedAnnualReturn: 0.06, annualVolatility: 0.15 }],
      correlation: [[1]],
    };
    const r = await resolveData(source, fakeDataApi());
    expect(r).toEqual({ kind: "assumptions", assetIds: ["eq"], assets: source.assets, correlation: [[1]] });
  });
});
