// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { SnapshotManifestEntry } from "../contracts/types";
import { createDataApi } from "./index";
import { defaultSnapshot, verifySnapshotChecksum } from "./snapshots";

// The real files written by data-pipeline/build.py: a cross-language checksum test.
import manifestText from "../../public/data/manifest.json?raw";
const snapshotFiles = import.meta.glob("../../public/data/snapshot-*.json", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const manifest = JSON.parse(manifestText) as SnapshotManifestEntry[];
// Several lineages can each have a current snapshot (default month-end data, long history).
// The default one is the first current entry; the long-history one says so in its description.
const current = manifest.find((e) => e.status === "current")!;
const fileText = (name: string) => {
  const key = Object.keys(snapshotFiles).find((k) => k.endsWith("/" + name));
  if (!key) throw new Error(`missing ${name}`);
  return snapshotFiles[key]!;
};

function server(files: Record<string, string>) {
  const calls: string[] = [];
  const fetchFn = async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const name = Object.keys(files).find((f) => url.endsWith("/data/" + f));
    return name === undefined ? new Response("not found", { status: 404 }) : new Response(files[name]);
  };
  return { calls, fetchFn };
}

const realFiles = () => ({ "manifest.json": manifestText, [current.file]: fileText(current.file) });

describe("bundled snapshot files", () => {
  it("manifest has one current month-end snapshot and at most one current long-history snapshot", () => {
    const cur = manifest.filter((e) => e.status === "current");
    expect(cur.filter((e) => !/^Long history/.test(e.description))).toHaveLength(1);
    expect(cur.filter((e) => /^Long history/.test(e.description)).length).toBeLessThanOrEqual(1);
    expect(cur[0]).toBe(current);
  });

  it("the default snapshot the UI starts with is the long history (iteration 3, D7)", () => {
    const flagged = manifest.filter((e) => (e as { isDefault?: boolean }).isDefault);
    expect(flagged).toHaveLength(1);
    expect(flagged[0]!.status).toBe("current");
    expect(flagged[0]!.description).toMatch(/^Long history/);
    expect(defaultSnapshot(manifest)).toBe(flagged[0]);
  });

  it("the pipeline's checksum verifies in the browser implementation", async () => {
    expect(await verifySnapshotChecksum(fileText(current.file))).toBe(true);
  });

  it("every snapshot file listed in the manifest verifies (superseded ones stay loadable)", async () => {
    for (const e of manifest) expect(await verifySnapshotChecksum(fileText(e.file))).toBe(true);
  });
});

describe("license status and caveats", () => {
  it("the current snapshot flags the development-only equity series and carries caveats", async () => {
    const d = createDataApi({ fetch: server(realFiles()).fetchFn, baseUrl: "https://example.test/" });
    const snap = await d.loadSnapshot(current.snapshotId);
    const equity = snap.assets.find((a) => a.id === "us_equity")!;
    expect(equity.licenseStatus).toBe("development-only");
    expect(equity.caveats!.join(" ")).toMatch(/not the S&P 500/);
    expect(equity.transform).toMatch(/month-end/);
    for (const a of snap.assets) expect(a.licenseStatus === "development-only" || a.licenseStatus === "cleared").toBe(true);
  });

  it("rejects an unknown license status", async () => {
    const { parseSnapshot } = await import("./snapshots");
    const { sha256Hex } = await import("./sha256");
    const zero = "0".repeat(64);
    const body = (status: string) =>
      JSON.stringify({
        snapshotId: "x",
        createdAt: "2026-01-01T00:00:00Z",
        frequency: "monthly",
        period: { start: "2000-01", end: "2000-01" },
        months: ["2000-01"],
        assets: [{ id: "a", label: "A", source: { name: "S", url: "", retrieved: "2026-01-01", license: "L" }, transform: "t", licenseStatus: status, returns: [0.01] }],
        checksumSha256: zero,
      });
    const signed = async (status: string) => {
      const text = body(status);
      return text.replace(zero, await sha256Hex(new TextEncoder().encode(text)));
    };
    await expect(parseSnapshot(await signed("cleared"), "x")).resolves.toBeTruthy();
    await expect(parseSnapshot(await signed("maybe"), "x")).rejects.toThrow(/license status/);
  });
});

describe("listSnapshots", () => {
  it("fetches the manifest relative to the base URL", async () => {
    const s = server(realFiles());
    const d = createDataApi({ fetch: s.fetchFn, baseUrl: "https://example.test/app/" });
    const list = await d.listSnapshots();
    expect(list.map((e) => e.snapshotId)).toContain(current.snapshotId);
    expect(s.calls).toEqual(["https://example.test/app/data/manifest.json"]);
  });

  it("caches the manifest", async () => {
    const s = server(realFiles());
    const d = createDataApi({ fetch: s.fetchFn, baseUrl: "https://example.test/" });
    await d.listSnapshots();
    await d.listSnapshots();
    expect(s.calls).toHaveLength(1);
  });

  it("gives a readable error when the manifest is missing, and retries later", async () => {
    const files: Record<string, string> = {};
    const s = server(files);
    const d = createDataApi({ fetch: s.fetchFn, baseUrl: "https://example.test/" });
    await expect(d.listSnapshots()).rejects.toThrow(/data\/manifest\.json.*404/);
    files["manifest.json"] = manifestText;
    await expect(d.listSnapshots()).resolves.toHaveLength(manifest.length);
  });

  it("rejects a manifest that is not JSON (e.g. an HTML fallback page)", async () => {
    const s = server({ "manifest.json": "<!doctype html><html></html>" });
    const d = createDataApi({ fetch: s.fetchFn, baseUrl: "https://example.test/" });
    await expect(d.listSnapshots()).rejects.toThrow(/manifest/i);
  });
});

describe("loadSnapshot", () => {
  it("loads, verifies and returns the snapshot in the contract shape", async () => {
    const s = server(realFiles());
    const d = createDataApi({ fetch: s.fetchFn, baseUrl: "https://example.test/" });
    const snap = await d.loadSnapshot(current.snapshotId);
    expect(snap.snapshotId).toBe(current.snapshotId);
    expect(snap.period).toEqual(current.period);
    expect(snap.months[0]).toBe(current.period.start);
    expect(snap.months.at(-1)).toBe(current.period.end);
    for (const a of snap.assets) expect(a.returns).toHaveLength(snap.months.length);
    expect(snap.inflation!.values).toHaveLength(snap.months.length);
    expect(snap.checksumSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("caches loaded snapshots", async () => {
    const s = server(realFiles());
    const d = createDataApi({ fetch: s.fetchFn, baseUrl: "https://example.test/" });
    const [a, b] = await Promise.all([d.loadSnapshot(current.snapshotId), d.loadSnapshot(current.snapshotId)]);
    expect(a).toBe(b);
    expect(s.calls.filter((c) => c.endsWith(current.file))).toHaveLength(1);
  });

  it("rejects a snapshot whose content does not match its checksum", async () => {
    const tampered = fileText(current.file).replace(/"returns":\[(-?[0-9.e-]+)/, (_m, v: string) => `"returns":[${Number(v) + 0.01}`);
    const s = server({ "manifest.json": manifestText, [current.file]: tampered });
    const d = createDataApi({ fetch: s.fetchFn, baseUrl: "https://example.test/" });
    await expect(d.loadSnapshot(current.snapshotId)).rejects.toThrow(/checksum/i);
  });

  it("rejects unknown snapshot ids", async () => {
    const d = createDataApi({ fetch: server(realFiles()).fetchFn, baseUrl: "https://example.test/" });
    await expect(d.loadSnapshot("1999-01-01-ffffff")).rejects.toThrow(/1999-01-01-ffffff.*not in the manifest/);
  });
});
