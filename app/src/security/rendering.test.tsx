// Security review (docs/SECURITY_REVIEW.md): data-supplied strings (snapshot labels, caveats, license
// names/URLs, CSV headers) render as inert text; URL fields accept only http(s); parsers stay
// linear on pathological input; nothing pollutes Object.prototype.
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Snapshot } from "../contracts/types";
import { createDataApi } from "../data/index";
import { isSafeUrl } from "../data/sanitize";
import { sha256Hex } from "../data/sha256";
import { parseSnapshot } from "../data/snapshots";
import { CaveatList, DevOnlyNotice } from "../ui/components/DataNotes";

const XSS = [
  `<img src=x onerror="globalThis.__xss=1">`,
  `"><script>globalThis.__xss=1</script>`,
  `<svg onload="globalThis.__xss=1"></svg>`,
  `javascript:globalThis.__xss=1`,
];

function hostileSnapshot(text: string): Snapshot {
  const source = { name: text, url: "https://example.test", retrieved: "2026-01-01", license: text };
  return {
    snapshotId: "x",
    createdAt: "2026-01-01T00:00:00Z",
    frequency: "monthly",
    period: { start: "2000-01", end: "2000-01" },
    months: ["2000-01"],
    assets: [{ id: "a", label: text, source, transform: text, licenseStatus: "development-only", caveats: [text], returns: [0] }],
    checksumSha256: "0".repeat(64),
  } as Snapshot;
}

describe("data-supplied text renders as text", () => {
  for (const payload of XSS) {
    it(`renders ${JSON.stringify(payload.slice(0, 30))} inertly`, () => {
      const view = (text: string) =>
        render(
          <>
            <DevOnlyNotice snapshot={hostileSnapshot(text)} />
            <CaveatList snapshot={hostileSnapshot(text)} />
          </>,
        ).container;
      const sel = "*";
      // Same element structure as a benign string (the notice's own icon included): no injected nodes.
      const benign = [...view("plain text").querySelectorAll(sel)].map((e) => e.tagName);
      const container = view(payload);
      expect([...container.querySelectorAll(sel)].map((e) => e.tagName)).toEqual(benign);
      expect(container.querySelectorAll("img, script, iframe, a, [onerror], [onload]")).toHaveLength(0);
      expect(container.textContent).toContain(payload);
      expect((globalThis as { __xss?: number }).__xss).toBeUndefined();
    });
  }
});

describe("URL fields accept only http(s)", () => {
  const rejected = [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "\u0000javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "blob:https://example.test/x",
    "//evil.test/x",
    "https://" + "a".repeat(2001),
    42,
    null,
  ];
  for (const u of rejected) {
    it(`rejects ${JSON.stringify(u).slice(0, 40)}`, () => expect(isSafeUrl(u)).toBe(false));
  }
  it("accepts https and the empty string", () => {
    expect(isSafeUrl("https://fred.stlouisfed.org/")).toBe(true);
    expect(isSafeUrl("")).toBe(true);
  });

  it("rejects a snapshot whose licenseUrl is a script URL (checksum valid)", async () => {
    const zero = "0".repeat(64);
    const source = { name: "S", url: "https://example.test/s", retrieved: "2026-01-01", license: "L", licenseUrl: "javascript:alert(1)" };
    const snap = {
      snapshotId: "x",
      createdAt: "2026-01-01T00:00:00Z",
      frequency: "monthly",
      period: { start: "2000-01", end: "2000-02" },
      months: ["2000-01", "2000-02"],
      assets: [{ id: "a", label: "A", source, transform: "t", returns: [0.01, 0.02] }],
      checksumSha256: zero,
    };
    const text = JSON.stringify(snap);
    const signed = text.replace(zero, await sha256Hex(text));
    await expect(parseSnapshot(signed, "x")).rejects.toThrow(/invalid/);
  });

  it("SEC-10 (fixed): plain http: URLs are rejected for license/source links", () => {
    expect(isSafeUrl("http://mba.tuck.dartmouth.edu/")).toBe(false);
  });
});

describe("CSV parser stays fast on pathological input (ReDoS / CPU)", () => {
  const api = () => createDataApi({ fetch: async () => new Response("", { status: 404 }) });
  const cases: Array<[string, string]> = [
    ["a 5 MB single line of separators", "date" + ",".repeat(5 * 1024 * 1024 - 10)],
    ["many long digit runs", "date,a\n" + Array.from({ length: 12_000 }, () => `2000-01,${"1".repeat(63)}x`).join("\n")],
    ["underscore-heavy header", "date," + "_".repeat(63) + "!\n2000-01,0.01\n"],
    ["deeply quoted cells", "date,a\n" + Array.from({ length: 10_000 }, () => '2000-01,"' + '""'.repeat(30) + '"').join("\n")],
    ["thousands of empty lines", "date,a" + "\n".repeat(4_000_000)],
  ];
  for (const [name, text] of cases) {
    it(`handles ${name} in under 3 s`, async () => {
      const t0 = performance.now();
      await api().parseReturnsCsv(text, "x.csv").catch(() => undefined);
      expect(performance.now() - t0).toBeLessThan(3000);
    });
  }
});

describe("prototype pollution", () => {
  it("no test in this file polluted Object.prototype", () => {
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, "polluted")).toBe(false);
  });
});
