// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { PresetSet, SnapshotManifestEntry } from "../contracts/types";
import { createDataApi } from "./index";
import { parsePresets } from "./presets";
import { sha256Hex } from "./sha256";
import { defaultSnapshot, parseManifest, verifySnapshotChecksum } from "./snapshots";

import manifestText from "../../public/data/manifest.json?raw";
const presetFiles = import.meta.glob("../../public/data/presets-*.json", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;

type Entry = SnapshotManifestEntry & { isDefault?: boolean; presetsFile?: string };
const manifest = JSON.parse(manifestText) as Entry[];
const def = manifest.find((e) => e.isDefault)!;
const presetsText = Object.entries(presetFiles).find(([k]) => k.endsWith("/" + def.presetsFile))![1];
const ZERO = "0".repeat(64);

/** Re-serialises `obj` compactly and signs it with the bundled checksum rule. */
async function signed(obj: unknown): Promise<string> {
  const text = JSON.stringify(obj, (k, v) => (k === "checksumSha256" ? ZERO : v)) + "\n";
  return text.replace(`"checksumSha256":"${ZERO}"`, `"checksumSha256":"${await sha256Hex(text)}"`);
}
const base = (): PresetSet => JSON.parse(presetsText) as PresetSet;
const assetIds = def.assets.map((a) => a.id);
const parse = (text: string) => parsePresets(text, def.snapshotId, assetIds);
async function rejects(mutate: (p: Record<string, any>) => void, why: RegExp) {
  const p = base() as unknown as Record<string, any>;
  mutate(p);
  await expect(parse(await signed(p))).rejects.toThrow(why);
}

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
const api = (files: Record<string, string>) => {
  const s = server(files);
  return { s, d: createDataApi({ fetch: s.fetchFn, baseUrl: "https://example.test/" }) };
};

describe("bundled presets (D8)", () => {
  it("the manifest's default snapshot is the long history and links its presets file", () => {
    expect(def.status).toBe("current");
    expect(def.period.start).toBe("1926-07");
    expect(def.presetsFile).toBe(`presets-${def.snapshotId}.json`);
    expect(manifest.filter((e) => e.isDefault)).toHaveLength(1);
  });

  it("the pipeline's checksum verifies in the browser", async () => {
    expect(await verifySnapshotChecksum(presetsText)).toBe(true);
  });

  it("loadPresets returns the default snapshot's presets in the contract shape", async () => {
    const { d } = api({ "manifest.json": manifestText, [def.presetsFile!]: presetsText });
    const p = await d.loadPresets();
    expect(p.schemaVersion).toBe(1);
    expect(p.snapshotId).toBe(def.snapshotId);
    expect(p.disclosure).toMatch(/US history only/);
    expect(p.disclosure).toMatch(/today's money/);
    expect(p.basis).toBe("real");
    expect(p.assets.map((a) => a.kind)).toEqual(["stocks", "bonds", "cash"]);
    for (const a of p.assets) {
      const { cautious, middle, hopeful } = a.levels;
      expect(cautious.expectedAnnualReturn).toBeLessThanOrEqual(middle.expectedAnnualReturn);
      expect(middle.expectedAnnualReturn).toBeLessThanOrEqual(hopeful.expectedAnnualReturn);
      expect(a.levels.middle.explanation.length).toBeGreaterThan(20);
    }
    expect(p.correlation).toHaveLength(3);
  });

  it("returns a fresh object with exactly the contract keys (no extra or inherited fields)", async () => {
    const p = await parse(presetsText);
    expect(Object.keys(p)).toEqual(["schemaVersion", "snapshotId", "method", "disclosure", "basis", "assets", "correlation", "checksumSha256"]);
    expect(Object.getPrototypeOf(p)).toBe(Object.prototype);
  });

  it("caches the presets", async () => {
    const { s, d } = api({ "manifest.json": manifestText, [def.presetsFile!]: presetsText });
    const [a, b] = await Promise.all([d.loadPresets(), d.loadPresets()]);
    expect(a).toBe(b);
    expect(s.calls.filter((c) => c.endsWith(def.presetsFile!))).toHaveLength(1);
  });

  it("gives a readable error when the presets file is missing, and retries later", async () => {
    const files: Record<string, string> = { "manifest.json": manifestText };
    const { d } = api(files);
    await expect(d.loadPresets()).rejects.toThrow(/presets.*404/);
    files[def.presetsFile!] = presetsText;
    await expect(d.loadPresets()).resolves.toBeTruthy();
  });

  it("gives a readable error when no snapshot has presets", async () => {
    const bare = manifest.map(({ presetsFile: _p, ...e }) => e);
    const { d } = api({ "manifest.json": JSON.stringify(bare) });
    await expect(d.loadPresets()).rejects.toThrow(/No beginner presets/);
  });
});

describe("default snapshot (D7)", () => {
  it("picks the entry flagged isDefault", () => {
    expect(defaultSnapshot(parseManifest(manifestText))?.snapshotId).toBe(def.snapshotId);
  });

  it("falls back to the first current entry when nothing is flagged", () => {
    const bare = manifest.map(({ isDefault: _d, ...e }) => e);
    const first = bare.find((e) => e.status === "current")!;
    expect(defaultSnapshot(parseManifest(JSON.stringify(bare)))?.snapshotId).toBe(first.snapshotId);
  });

  it("returns undefined for an empty manifest", () => {
    expect(defaultSnapshot([])).toBeUndefined();
  });
});

describe("manifest checks for the new fields", () => {
  const withEntry = (patch: (e: Record<string, unknown>[]) => void) => {
    const m = JSON.parse(manifestText) as Record<string, unknown>[];
    patch(m);
    return JSON.stringify(m);
  };
  it("rejects two default snapshots", () => {
    expect(() => parseManifest(withEntry((m) => m.forEach((e) => e.status === "current" && (e.isDefault = true))))).toThrow(/default/);
  });
  it("rejects a superseded default", () => {
    expect(() =>
      parseManifest(withEntry((m) => m.forEach((e) => (e.status === "superseded" ? (e.isDefault = true) : delete e.isDefault)))),
    ).toThrow(/default/);
  });
  it("rejects a non-boolean isDefault", () => {
    expect(() => parseManifest(withEntry((m) => (m.find((e) => e.isDefault)!.isDefault = "yes")))).toThrow(/default/);
  });
  it.each(["../presets-x.json", "presets-other.json", "https://evil.test/p.json", "snapshot-2026-11-17-221ae6.json", ""])(
    "rejects presetsFile %s",
    (f) => {
      expect(() => parseManifest(withEntry((m) => (m.find((e) => e.isDefault)!.presetsFile = f)))).toThrow(/presets file/);
    },
  );
});

describe("hostile or malformed presets files are rejected", () => {
  it("tampered content (checksum)", async () => {
    await expect(parse(presetsText.replace('"expectedAnnualReturn":0.0896', '"expectedAnnualReturn":0.4896'))).rejects.toThrow(/checksum/);
  });
  it("not JSON", async () => {
    await expect(parse("<!doctype html>")).rejects.toThrow(/checksum|JSON/);
  });
  it("a file that is too large", async () => {
    await expect(parse(" ".repeat(300_000) + presetsText)).rejects.toThrow(/too large/);
  });
  it("prototype-pollution keys", async () => {
    const text = (await signed(base())).replace('"schemaVersion":1', '"__proto__":{"x":1},"schemaVersion":1');
    const fixed = text.replace(/"checksumSha256":"[0-9a-f]{64}"/, `"checksumSha256":"${ZERO}"`);
    await expect(parse(fixed.replace(ZERO, await sha256Hex(fixed)))).rejects.toThrow(/forbidden key/);
  });
  it("unknown top-level field", () => rejects((p) => (p.extra = 1), /unknown fields/));
  it("unknown level field", () => rejects((p) => (p.assets[0].levels.middle.html = "<b>"), /unknown fields/));
  it("missing basis", () => rejects((p) => delete p.basis, /basis/));
  it("nominal basis (would be deflated twice or not at all)", () => rejects((p) => (p.basis = "nominal"), /basis/));
  it("unsupported schema version", () => rejects((p) => (p.schemaVersion = 2), /schema version/));
  it("presets for a different snapshot", () => rejects((p) => (p.snapshotId = "2026-11-17-1df7c2"), /different snapshot/));
  it("empty disclosure", () => rejects((p) => (p.disclosure = " "), /disclosure/));
  it("disclosure with a bidi override", () => rejects((p) => (p.disclosure = "US only ‮"), /disclosure/));
  it("method with a control character", () => rejects((p) => (p.method = "a\u0007b"), /method/));
  it("unknown asset kind", () => rejects((p) => (p.assets[2].kind = "gold"), /kind/));
  it("repeated asset kind", () => rejects((p) => (p.assets[1].kind = "stocks"), /kind/));
  it("no assets", () => rejects((p) => ((p.assets = []), (p.correlation = [])), /assets/));
  it("source asset not in the snapshot", () => rejects((p) => (p.assets[0].sourceAssetId = "us_gold"), /source asset/));
  it("source asset id that is a prototype member", () => rejects((p) => (p.assets[0].sourceAssetId = "toString"), /source asset/));
  it("label with markup", () => rejects((p) => (p.assets[0].label = "<img src=x onerror=alert(1)>"), /label/));
  it("label that looks like a spreadsheet formula", () => rejects((p) => (p.assets[0].label = "=HYPERLINK(1)"), /label/));
  it("missing level", () => rejects((p) => delete p.assets[0].levels.hopeful, /levels/));
  it("levels out of order", () => rejects((p) => (p.assets[0].levels.cautious.expectedAnnualReturn = 0.2), /order/));
  it("return out of range", () => rejects((p) => (p.assets[0].levels.hopeful.expectedAnnualReturn = 0.9), /return/));
  it("return as a string", () => rejects((p) => (p.assets[0].levels.middle.expectedAnnualReturn = "0.1"), /return/));
  it("negative volatility", () => rejects((p) => (p.assets[1].levels.middle.annualVolatility = -0.1), /volatility/));
  it("non-finite volatility (1e999)", async () => {
    const text = (await signed(base())).replace('"annualVolatility":0.2025', '"annualVolatility":1e999');
    const z = text.replace(/"checksumSha256":"[0-9a-f]{64}"/, `"checksumSha256":"${ZERO}"`);
    await expect(parse(z.replace(ZERO, await sha256Hex(z)))).rejects.toThrow(/volatility/);
  });
  it("empty explanation", () => rejects((p) => (p.assets[0].levels.middle.explanation = ""), /explanation/));
  it("correlation of the wrong size", () => rejects((p) => p.correlation.pop(), /correlation/));
  it("asymmetric correlation", () => rejects((p) => (p.correlation[0][1] = 0.5), /correlation/));
  it("correlation diagonal not 1", () => rejects((p) => (p.correlation[1][1] = 0.9), /correlation/));
  it("correlation outside [-1, 1]", () => rejects((p) => ((p.correlation[0][1] = 1.5), (p.correlation[1][0] = 1.5)), /correlation/));
  it("correlation that is not positive semidefinite", () =>
    rejects((p) => {
      p.correlation = [
        [1, 0.9, -0.9],
        [0.9, 1, 0.9],
        [-0.9, 0.9, 1],
      ];
    }, /correlation/));
  it("deeply nested junk", () => rejects((p) => (p.method = JSON.parse("[".repeat(40) + "]".repeat(40))), /nested|method/));
});
