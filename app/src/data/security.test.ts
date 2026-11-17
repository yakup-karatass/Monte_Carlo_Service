// @vitest-environment node
// Security hardening of the data layer (ITERATION_2_BACKLOG A3): hostile CSV uploads, file names,
// fetched manifest/snapshot JSON, and the sanitizers shared with the scenario store.
import { describe, expect, it } from "vitest";
import { createDataApi } from "./index";
import { MAX_CELL_CHARS, MAX_LABEL_CHARS } from "./csv";
import { displayText, isSafeLabel, safeFileName, safeJsonParse } from "./sanitize";
import { parseManifest, parseSnapshot } from "./snapshots";
import { sha256Hex } from "./sha256";

const malicious = import.meta.glob("../../../data-pipeline/samples/malicious/*.csv", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const api = () => createDataApi({ fetch: async () => new Response("", { status: 404 }) });

function body(n = 24, header = "date,stocks"): string {
  const lines = [header];
  const values = ",0.01".repeat(Math.max(1, header.split(",").length - 1));
  for (let i = 0; i < n; i++) lines.push(`${2000 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}${values}`);
  return lines.join("\n") + "\n";
}

describe("malicious sample CSVs (data-pipeline/samples/malicious/)", () => {
  it("are found", () => {
    expect(Object.keys(malicious).length).toBeGreaterThanOrEqual(15);
  });
  for (const [path, text] of Object.entries(malicious)) {
    const name = path.split("/").pop()!;
    it(`${name} is rejected without echoing the hostile text raw`, async () => {
      let message = "";
      try {
        await api().parseReturnsCsv(text, name);
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message).not.toBe("");
      expect(message.length).toBeLessThan(600);
      expect(message).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069\u200b-\u200f]/);
      expect(message).not.toMatch(/<img|=HYPERLINK|cmd\|/);
    });
  }
});

describe("CSV upload limits", () => {
  it("rejects a header label longer than the label limit", async () => {
    await expect(api().parseReturnsCsv(body(24, "date," + "x".repeat(MAX_LABEL_CHARS + 1)))).rejects.toThrow(/longer than/);
  });
  it("accepts a label at the limit", async () => {
    await expect(api().parseReturnsCsv(body(24, "date," + "x".repeat(MAX_LABEL_CHARS)))).resolves.toBeDefined();
  });
  it("rejects a value cell longer than the cell limit", async () => {
    const text = body().replace("2000-02,0.01", `2000-02,0.${"1".repeat(MAX_CELL_CHARS)}`);
    await expect(api().parseReturnsCsv(text)).rejects.toThrow(/too long/);
  });
  it("rejects non-finite numbers", async () => {
    await expect(api().parseReturnsCsv(body().replace("2000-02,0.01", "2000-02,1e999"))).rejects.toThrow(/not a number/);
  });
  it("rejects an unterminated quote", async () => {
    await expect(api().parseReturnsCsv(body(24, 'date,"stocks'))).rejects.toThrow(/quote/);
  });
  it("rejects a string upload larger than the byte limit", async () => {
    const big = "date,stocks\n" + "2000-01,0.01\n".repeat(500_000);
    await expect(api().parseReturnsCsv(big)).rejects.toThrow(/larger than/);
  });
});

describe("formula injection", () => {
  for (const label of ["=1+1", "+1", "-x", "@SUM(A1)", "\t=1","＝1+1"]) {
    it(`rejects the column name ${JSON.stringify(label)}`, async () => {
      await expect(api().parseReturnsCsv(body(24, `date,"${label}"`))).rejects.toThrow(/cannot start with/);
    });
  }
  it("still accepts signed numbers in value cells", async () => {
    const { dataset } = await api().parseReturnsCsv(body().replace("2000-02,0.01", "2000-02,-0.02").replace("2000-03,0.01", "2000-03,+0.03"));
    expect(dataset.assets[0]!.returns.slice(1, 3)).toEqual([-0.02, 0.03]);
  });
  it("does not echo a formula-like value cell in the error", async () => {
    const text = body().replace("2000-02,0.01", "2000-02,=HYPERLINK(1)");
    await expect(api().parseReturnsCsv(text)).rejects.toThrow(/Line 3.*is not a number/);
    await expect(api().parseReturnsCsv(text)).rejects.not.toThrow(/HYPERLINK/);
  });
});

describe("asset ids and labels", () => {
  it("never produces an id that is an Object.prototype key", async () => {
    const { dataset } = await api().parseReturnsCsv(body(24, "date,toString,valueOf,hasOwnProperty"));
    for (const a of dataset.assets) expect(a.id in Object.prototype).toBe(false);
  });
  it("rejects labels with HTML markup characters, control or bidi characters", () => {
    expect(isSafeLabel("<b>x</b>")).toBe(false);
    expect(isSafeLabel("a\u0007b")).toBe(false);
    expect(isSafeLabel("abc\u202Eexe")).toBe(false);
    expect(isSafeLabel("US stocks (S&P 500), 60/40 'core'")).toBe(true);
  });
});

describe("file names", () => {
  it("strips paths, control and bidi characters and limits length", () => {
    expect(safeFileName("C:\\fakepath\\..\\returns.csv")).toBe("returns.csv");
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("evil\u202Evsc.exe")).toBe("evilvsc.exe");
    expect(safeFileName("=cmd.csv")).toBe("'=cmd.csv");
    expect(safeFileName("")).toBe("upload.csv");
    expect(safeFileName("a".repeat(500) + ".csv").length).toBeLessThanOrEqual(100);
  });
  it("is applied to the dataset and its attribution", async () => {
    const { dataset } = await api().parseReturnsCsv(body(), "C:\\Users\\me\\=evil\u202E.csv");
    expect(dataset.fileName).toBe("'=evil.csv");
    expect(dataset.assets[0]!.source.attribution).toBe("File: '=evil.csv");
  });
  it("displayText neutralises and truncates echoed text", () => {
    expect(displayText("=1+1")).toBe("'=1+1");
    expect(displayText("a\u0000b\u202Ec")).toBe("abc");
    expect(displayText("x".repeat(100), 10)).toBe("xxxxxxxxx…");
  });
});

describe("JSON prototype pollution", () => {
  it("safeJsonParse rejects __proto__, constructor and prototype keys at any depth", () => {
    expect(() => safeJsonParse('{"__proto__":{"polluted":1}}')).toThrow(/forbidden key/);
    expect(() => safeJsonParse('[{"a":{"constructor":{"prototype":{}}}}]')).toThrow(/forbidden key/);
    expect(() => safeJsonParse('{"a":[{"prototype":1}]}')).toThrow(/forbidden key/);
    expect(safeJsonParse('{"a":[1,{"b":"__proto__"}]}')).toEqual({ a: [1, { b: "__proto__" }] });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

const entry = {
  snapshotId: "2026-01-01-abcdef",
  file: "snapshot-2026-01-01-abcdef.json",
  period: { start: "2000-01", end: "2000-02" },
  assets: [{ id: "a", label: "A" }],
  status: "current",
  description: "d",
};

describe("manifest shape", () => {
  const parse = (x: unknown) => parseManifest(JSON.stringify(x));
  it("accepts a well-formed entry", () => {
    expect(parse([entry])).toHaveLength(1);
  });
  it.each([
    ["__proto__ key", '[{"__proto__":{"x":1}}]'],
    ["unknown key", JSON.stringify([{ ...entry, extra: 1 }])],
    ["bad status", JSON.stringify([{ ...entry, status: "live" }])],
    ["bad period", JSON.stringify([{ ...entry, period: { start: "2000", end: "2000-02" } }])],
    ["path in file", JSON.stringify([{ ...entry, file: "../snapshot-x.json" }])],
    ["bad snapshot id", JSON.stringify([{ ...entry, snapshotId: "a/b" }])],
    ["duplicate snapshot id", JSON.stringify([entry, entry])],
    ["label with markup", JSON.stringify([{ ...entry, assets: [{ id: "a", label: "<script>" }] }])],
    ["non-string description", JSON.stringify([{ ...entry, description: 5 }])],
  ])("rejects %s", (_why, text) => {
    expect(() => parseManifest(text)).toThrow(/manifest/i);
  });
});

async function signed(snap: Record<string, unknown>): Promise<string> {
  const zero = "0".repeat(64);
  const text = JSON.stringify({ ...snap, checksumSha256: zero });
  const sum = await sha256Hex(text);
  return text.replace(zero, sum);
}

const source = { name: "S", url: "https://example.test/s", retrieved: "2026-01-01", license: "L" };
const snap = {
  snapshotId: "x",
  createdAt: "2026-01-01T00:00:00Z",
  frequency: "monthly",
  period: { start: "2000-01", end: "2000-02" },
  months: ["2000-01", "2000-02"],
  assets: [{ id: "a", label: "A", source, transform: "t", returns: [0.01, 0.02] }],
};

describe("snapshot shape", () => {
  it("accepts a well-formed snapshot", async () => {
    await expect(parseSnapshot(await signed(snap), "x")).resolves.toBeDefined();
  });
  it.each([
    ["javascript: source url", { ...snap, assets: [{ ...snap.assets[0], source: { ...source, url: "javascript:alert(1)" } }] }],
    ["unknown top-level key", { ...snap, extra: 1 }],
    ["unknown asset key", { ...snap, assets: [{ ...snap.assets[0], evil: 1 }] }],
    ["duplicate asset ids", { ...snap, assets: [snap.assets[0], snap.assets[0]] }],
    ["Object.prototype asset id", { ...snap, assets: [{ ...snap.assets[0], id: "constructor" }] }],
    ["unsorted months", { ...snap, months: ["2000-02", "2000-01"], period: { start: "2000-02", end: "2000-01" } }],
    ["label with control characters", { ...snap, assets: [{ ...snap.assets[0], label: "A\u0000" }] }],
    ["missing source", { ...snap, assets: [{ ...snap.assets[0], source: undefined }] }],
    ["bad createdAt", { ...snap, createdAt: "yesterday" }],
  ])("rejects %s", async (_why, bad) => {
    await expect(parseSnapshot(await signed(bad as Record<string, unknown>), "x")).rejects.toThrow(/invalid/);
  });
  it("rejects a __proto__ key even with a valid checksum", async () => {
    // Object spread cannot create a "__proto__" key, so the hostile text is built by hand and signed.
    const zero = "0".repeat(64);
    const hostile = JSON.stringify({ ...snap, checksumSha256: zero }).replace('"frequency"', '"__proto__":{"polluted":true},"frequency"');
    const sum = await sha256Hex(hostile);
    await expect(parseSnapshot(hostile.replace(zero, sum), "x")).rejects.toThrow(/invalid|forbidden/);
  });
});
