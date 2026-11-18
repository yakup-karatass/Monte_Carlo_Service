// @vitest-environment node
// Turkish interface: every English string the code can show has a Turkish entry with the same
// placeholders, and the Turkish text keeps the wording rules (no advice language).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { collectKeys } from "./keys";
import { NOTE_KEYS } from "./notes";
import { TR, TR_PARTS } from "./tr";
import { getLang, setLang, t, tp } from "./index";
import { FORBIDDEN_PHRASES_TR } from "../lib/wording";
import { formatPct } from "../lib/format";

const uiDir = fileURLToPath(new URL("..", import.meta.url));
const appDir = fileURLToPath(new URL("../../..", import.meta.url));
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
/** Words that read the same in Turkish (model names, units, symbols) need no entry. */
const sameInTurkish = (k: string) => !/[A-Za-z]{2,}/.test(k) || /^[a-z]+$/.test(k) || /^\{\w+\}\w?$/.test(k);

afterEach(() => setLang("en"));

describe("Turkish dictionary", () => {
  const keys = collectKeys(uiDir);

  it("has an entry for every string the code passes to t(), tx() or tp()", () => {
    const missing = [...new Set(keys.map((k) => k.key))].filter((k) => !(k in TR) && !sameInTurkish(k));
    expect(missing).toEqual([]);
  });

  it("has entries for the data-file strings shown in the interface", () => {
    const report = JSON.parse(readFileSync(`${appDir}/public/validation/report.json`, "utf8")) as { cases: Array<{ name: string }> };
    const manifest = JSON.parse(readFileSync(`${appDir}/public/data/manifest.json`, "utf8")) as Array<{ presetsFile?: string; isDefault?: boolean }>;
    const presetsFile = manifest.find((s) => s.isDefault && s.presetsFile)?.presetsFile;
    expect(presetsFile).toBeTruthy();
    const presets = JSON.parse(readFileSync(`${appDir}/public/data/${presetsFile}`, "utf8")) as { method: string; disclosure: string; assets: Array<{ label: string }> };
    const snapshots = manifest
      .map((e) => (e as { file?: string }).file)
      .filter((f): f is string => !!f)
      .map((f) => JSON.parse(readFileSync(`${appDir}/public/data/${f}`, "utf8")) as { assets: Array<{ label: string; caveats?: string[] }> });
    const data = [
      ...report.cases.map((c) => c.name),
      presets.method,
      presets.disclosure,
      ...presets.assets.map((a) => a.label),
      ...snapshots.flatMap((s) => s.assets.flatMap((a) => [a.label, ...(a.caveats ?? [])])),
      ...NOTE_KEYS,
    ];
    expect(data.filter((k) => !(k in TR))).toEqual([]);
  });

  it("keeps the same placeholders in every Turkish entry", () => {
    const bad = Object.entries(TR).filter(([en, tr]) => placeholders(en).join() !== placeholders(tr).join()).map(([en]) => en);
    expect(bad).toEqual([]);
  });

  it("uses no advice or certainty wording in Turkish", () => {
    const bad = Object.values(TR).filter((tr) => FORBIDDEN_PHRASES_TR.some((re) => re.test(tr)));
    expect(bad).toEqual([]);
  });

  it("defines each key once across the dictionary files", () => {
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const [part, dict] of Object.entries(TR_PARTS))
      for (const k of Object.keys(dict)) {
        if (seen.has(k)) dupes.push(`${k} (${seen.get(k)} and ${part})`);
        seen.set(k, part);
      }
    expect(dupes).toEqual([]);
  });

  it("has no entries the code no longer uses", () => {
    const used = new Set(keys.map((k) => k.key));
    const report = JSON.parse(readFileSync(`${appDir}/public/validation/report.json`, "utf8")) as { cases: Array<{ name: string }> };
    report.cases.forEach((c) => used.add(c.name));
    NOTE_KEYS.forEach((k) => used.add(k));
    const dataText = ["presets-2026-11-17-221ae6.json", "manifest.json"]
      .map((f) => readFileSync(`${appDir}/public/data/${f}`, "utf8"))
      .concat(
        (JSON.parse(readFileSync(`${appDir}/public/data/manifest.json`, "utf8")) as Array<{ file?: string }>)
          .filter((e) => e.file)
          .map((e) => readFileSync(`${appDir}/public/data/${e.file}`, "utf8")),
      )
      .join(" ");
    const unused = Object.keys(TR).filter((k) => !used.has(k) && !dataText.includes(JSON.stringify(k).slice(1, -1)));
    expect(unused).toEqual([]);
  });
});

describe("t()", () => {
  it("returns English unchanged and Turkish after setLang", () => {
    expect(t("Results")).toBe("Results");
    setLang("tr");
    expect(getLang()).toBe("tr");
    expect(t("Results")).toBe("Sonuçlar");
    expect(t("{n} years", { n: 15 })).toBe("15 yıl");
    expect(t("a string with no entry")).toBe("a string with no entry");
  });

  it("formats numbers in the interface language", () => {
    setLang("tr");
    expect(formatPct(0.412, 1)).toBe("%41,2");
    setLang("en");
    expect(formatPct(0.412, 1)).toBe("41.2%");
  });

  it("picks the singular or plural source string", () => {
    expect(tp(1, "{n} check", "{n} checks")).toBe("1 check");
    expect(tp(3, "{n} check", "{n} checks")).toBe("3 checks");
  });
});
