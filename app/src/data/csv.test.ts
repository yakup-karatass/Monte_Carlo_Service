// @vitest-environment node
import { FORBIDDEN_PHRASES } from "../ui/lib/wording";
import { describe, expect, it } from "vitest";
import { createDataApi } from "./index";
import { sha256Hex } from "./sha256";

function months(start: string, n: number): string[] {
  let [y, m] = start.split("-").map(Number) as [number, number];
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/** n monthly rows, alternating small returns. */
function csv(n: number, header = "date,stocks,bonds,inflation", row?: (m: string, i: number) => string): string {
  const lines = [header];
  months("2000-01", n).forEach((m, i) => {
    lines.push(row ? row(m, i) : `${m},${i % 2 ? 0.012 : -0.008},0.003,0.002`);
  });
  return lines.join("\n") + "\n";
}

const api = () => createDataApi({ fetch: async () => new Response("", { status: 404 }) });

describe("parseReturnsCsv: valid files", () => {
  it("parses assets, inflation, months and period", async () => {
    const { dataset, warnings } = await api().parseReturnsCsv(csv(120), "mine.csv");
    expect(dataset.months).toHaveLength(120);
    expect(dataset.period).toEqual({ start: "2000-01", end: "2009-12" });
    expect(dataset.assets.map((a) => a.id)).toEqual(["stocks", "bonds"]);
    expect(dataset.assets[0]!.returns.slice(0, 2)).toEqual([-0.008, 0.012]);
    expect(dataset.inflation!.values[0]).toBe(0.002);
    expect(dataset.fileName).toBe("mine.csv");
    expect(dataset.frequency).toBe("monthly");
    expect(dataset.assets[0]!.source.name).toBe("User upload");
    expect(warnings).toEqual([]);
  });

  it("uses the SHA-256 of the file content as checksum and registers the dataset", async () => {
    const text = csv(120);
    const d = api();
    const { dataset } = await d.parseReturnsCsv(text, "a.csv");
    expect(dataset.checksumSha256).toBe(await sha256Hex(new TextEncoder().encode(text)));
    expect(dataset.snapshotId).toBe(`upload-${dataset.checksumSha256.slice(0, 12)}`);
    expect(d.getUploadedDataset(dataset.checksumSha256)).toBe(dataset);
    expect(d.getUploadedDataset("0".repeat(64))).toBeUndefined();
  });

  it("accepts a File object and takes its name", async () => {
    const file = new File([csv(120)], "broker.csv", { type: "text/csv" });
    const { dataset } = await api().parseReturnsCsv(file);
    expect(dataset.fileName).toBe("broker.csv");
  });

  it("tolerates BOM, CRLF, blank lines, spaces, quotes and YYYY-MM-DD dates", async () => {
    const body = csv(120)
      .split("\n")
      .map((l, i) => (i === 0 ? ` Date , "Stocks", bonds ,Inflation` : l.replace(/^(\d{4}-\d{2})/, "$1-01")))
      .join("\r\n");
    const { dataset } = await api().parseReturnsCsv("﻿" + body.replace("\r\n2000-05", "\r\n\r\n2000-05") + "\r\n\r\n");
    expect(dataset.months[0]).toBe("2000-01");
    expect(dataset.assets[0]!.label).toBe("Stocks");
  });

  it("accepts semicolon-separated files", async () => {
    const { dataset } = await api().parseReturnsCsv(csv(120).replace(/,/g, ";"));
    expect(dataset.assets).toHaveLength(2);
  });

  it("works without an inflation column", async () => {
    const { dataset } = await api().parseReturnsCsv(csv(120, "date,a", (m) => `${m},0.01`));
    expect(dataset.inflation).toBeUndefined();
    expect(dataset.assets).toHaveLength(1);
  });

  it("makes unique ids from labels", async () => {
    const { dataset } = await api().parseReturnsCsv(csv(120, "date,US Stocks,US-Stocks", (m) => `${m},0.01,0.02`));
    expect(dataset.assets.map((a) => a.id)).toEqual(["us_stocks", "us_stocks_2"]);
    expect(dataset.assets.map((a) => a.label)).toEqual(["US Stocks", "US-Stocks"]);
  });
});

describe("parseReturnsCsv: warnings", () => {
  it("warns when shorter than 10 years", async () => {
    const { warnings } = await api().parseReturnsCsv(csv(36));
    expect(warnings.join(" ")).toMatch(/36 months.*10 years/);
    // Neutral wording (risks_and_compliance §3): no "is recommended".
    for (const phrase of FORBIDDEN_PHRASES) expect(warnings.join(" ")).not.toMatch(phrase);
  });

  it("warns about missing months but keeps the data", async () => {
    const text = csv(130)
      .split("\n")
      .filter((l) => !l.startsWith("2001-03") && !l.startsWith("2001-04"))
      .join("\n");
    const { dataset, warnings } = await api().parseReturnsCsv(text);
    expect(dataset.months).toHaveLength(128);
    expect(warnings.join(" ")).toMatch(/2001-02.*2001-05.*2 months/);
  });

  it("converts price levels to returns with a dividend warning", async () => {
    const text = csv(121, "date,fund", (m, i) => `${m},${(100 * 1.01 ** i).toFixed(6)}`);
    const { dataset, warnings } = await api().parseReturnsCsv(text);
    expect(dataset.months[0]).toBe("2000-02");
    expect(dataset.assets[0]!.returns[0]).toBeCloseTo(0.01, 6);
    expect(dataset.assets[0]!.transform).toMatch(/price/i);
    expect(warnings.join(" ")).toMatch(/price levels.*dividends/i);
  });

  it("converts an index-level inflation column (CPI) too", async () => {
    const text = csv(121, "date,a,inflation", (m, i) => `${m},0.01,${(250 * 1.002 ** i).toFixed(4)}`);
    const { dataset, warnings } = await api().parseReturnsCsv(text);
    expect(dataset.inflation!.values[0]).toBeCloseTo(0.002, 5);
    expect(warnings.join(" ")).toMatch(/inflation.*index/i);
  });

  it("warns about values outside the usual monthly range", async () => {
    const text = csv(120, "date,a", (m, i) => `${m},${i === 5 ? 0.75 : 0.01}`);
    const { warnings } = await api().parseReturnsCsv(text);
    expect(warnings.join(" ")).toMatch(/2000-06.*0\.75.*60%/);
  });

  it("reads percent signs as percentages, with a warning", async () => {
    const text = csv(120, "date,a", (m) => `${m},1.5%`);
    const { dataset, warnings } = await api().parseReturnsCsv(text);
    expect(dataset.assets[0]!.returns[0]).toBeCloseTo(0.015, 12);
    expect(warnings.join(" ")).toMatch(/%/);
  });
});

describe("parseReturnsCsv: readable errors", () => {
  const bad = async (text: string) => {
    try {
      await api().parseReturnsCsv(text, "x.csv");
    } catch (e) {
      return (e as Error).message;
    }
    throw new Error("expected parseReturnsCsv to throw");
  };

  it("rejects an empty file", async () => {
    expect(await bad("")).toMatch(/empty/i);
  });

  it("requires a date column first", async () => {
    expect(await bad("month,a\n2000-01,0.01\n")).toMatch(/first column.*"date"/);
  });

  it("requires at least one data column", async () => {
    expect(await bad(csv(20, "date", (m) => m))).toMatch(/at least one column/i);
  });

  it("rejects duplicate column names", async () => {
    expect(await bad(csv(20, "date,a,A", (m) => `${m},0.01,0.01`))).toMatch(/twice/i);
  });

  it("reports bad dates with the line number", async () => {
    const text = csv(20).replace("2000-03", "2000/03");
    expect(await bad(text)).toMatch(/line 4.*2000\/03.*YYYY-MM/i);
  });

  it("reports non-numeric values with line and column", async () => {
    const text = csv(20).replace("2000-02,0.012", "2000-02,abc");
    expect(await bad(text)).toMatch(/line 3.*"stocks".*"abc".*not a number/i);
  });

  it("explains decimal commas", async () => {
    const text = csv(20, "date;a", (m) => `${m};0,012`);
    expect(await bad(text)).toMatch(/decimal separator/i);
  });

  it("reports empty values", async () => {
    const text = csv(20).replace("2000-02,0.012", "2000-02,");
    expect(await bad(text)).toMatch(/line 3.*"stocks".*empty/i);
  });

  it("reports rows with the wrong number of values", async () => {
    const text = csv(20).replace("2000-02,0.012,0.003,0.002", "2000-02,0.012,0.003");
    expect(await bad(text)).toMatch(/line 3.*3 values.*4 columns/i);
  });

  it("rejects unsorted dates", async () => {
    const lines = csv(20).trim().split("\n");
    [lines[3], lines[4]] = [lines[4]!, lines[3]!];
    expect(await bad(lines.join("\n"))).toMatch(/oldest to newest/i);
  });

  it("rejects duplicate months", async () => {
    const lines = csv(20).trim().split("\n");
    lines.splice(4, 0, lines[4]!);
    expect(await bad(lines.join("\n"))).toMatch(/2000-04.*twice/i);
  });

  it("rejects fewer than 12 months", async () => {
    expect(await bad(csv(11))).toMatch(/at least 12 months/i);
  });

  it("rejects losses of 100% or more", async () => {
    expect(await bad(csv(20, "date,a", (m, i) => `${m},${i === 2 ? -1.2 : 0.01}`))).toMatch(/2000-03.*more than 100%/);
  });

  it("rejects percentages written as plain numbers", async () => {
    expect(await bad(csv(20, "date,a", (m, i) => `${m},${i % 2 ? 1.5 : -0.7}`))).toMatch(/decimals.*0\.015/);
  });

  it("explains percentages even when some are below -100", async () => {
    expect(await bad(csv(20, "date,a", (m, i) => `${m},${i % 2 ? 3.1 : -2.74}`))).toMatch(/decimals.*0\.015/);
  });

  it("rejects gross returns (1 + r)", async () => {
    expect(await bad(csv(20, "date,a", (m, i) => `${m},${i % 2 ? 1.01 : 0.99}`))).toMatch(/1 \+ r/);
  });

  it("rejects non-UTF-8 files", async () => {
    const bytes = new Uint8Array([0x64, 0x61, 0x74, 0x65, 0x2c, 0xe9, 0x0a]);
    await expect(api().parseReturnsCsv(new File([bytes], "latin1.csv"))).rejects.toThrow(/UTF-8/);
  });
});
