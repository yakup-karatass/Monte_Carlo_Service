// MOCK DataApi for UI development. NOT the real data module (app/src/data/, database agent).
// The snapshot below is synthetic: its returns are generated, not downloaded.

import type { DataApi, PresetSet, Snapshot, SnapshotManifestEntry, UploadedDataset } from "../../contracts/types";
import { mulberry32, normalSource } from "../lib/rng";

const FRED_LICENSE = {
  name: "FRED, Federal Reserve Bank of St. Louis (mock entry)",
  url: "https://fred.stlouisfed.org/",
  retrieved: "2026-11-01",
  license: "Public domain (U.S. government work), per series notes",
  attribution:
    "Mock attribution text. This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.",
};

const MANIFEST: SnapshotManifestEntry[] = [
  {
    snapshotId: "mock-2026-11-01-000000",
    file: "snapshot-mock.json",
    period: { start: "1990-01", end: "2025-12" },
    assets: [
      { id: "us_tbill_3m", label: "US 3-month Treasury bills" },
      { id: "us_treasury_10y", label: "US 10-year government bonds" },
    ],
    status: "current",
    description: "Mock snapshot for interface development. Synthetic numbers, not real history.",
  },
];

function months(start: string, end: string): string[] {
  const out: string[] = [];
  let [y, m] = start.split("-").map(Number) as [number, number];
  const [ey, em] = end.split("-").map(Number) as [number, number];
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

async function sha256Hex(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const buf = await subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) >>> 0;
  return h.toString(16).padStart(64, "0");
}

function parseCsvText(text: string, fileName: string): { header: string[]; rows: string[][]; warnings: string[] } {
  const lines = text
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "");
  if (lines.length < 2) throw new Error(`${fileName}: the file needs a header row and at least one data row.`);
  const header = lines[0]!.split(",").map((h) => h.trim());
  if (header[0]?.toLowerCase() !== "date")
    throw new Error(`${fileName}: the first column must be called "date" (format YYYY-MM).`);
  if (header.length < 2) throw new Error(`${fileName}: add at least one return column after "date".`);
  const rows = lines.slice(1).map((l) => l.split(",").map((c) => c.trim()));
  return { header, rows, warnings: [] };
}

/** Mock beginner ranges (synthetic round numbers, not derived from real data). */
export const MOCK_PRESETS: PresetSet = {
  schemaVersion: 1,
  snapshotId: "mock-2026-11-01-000000",
  method: "Mock ranges for interface development: low, typical and high 20-year periods of a synthetic history.",
  disclosure: "Mock numbers. The real ranges are based on US history only; other markets differ.",
  basis: "real",
  assets: [
    {
      kind: "stocks",
      sourceAssetId: "us_equity",
      label: "Stocks",
      levels: {
        cautious: { expectedAnnualReturn: 0.045, annualVolatility: 0.17, explanation: "Like one of the weaker 20-year stretches." },
        middle: { expectedAnnualReturn: 0.075, annualVolatility: 0.16, explanation: "Like a typical 20-year stretch." },
        hopeful: { expectedAnnualReturn: 0.1, annualVolatility: 0.15, explanation: "Like one of the stronger 20-year stretches." },
      },
    },
    {
      kind: "bonds",
      sourceAssetId: "us_treasury_10y",
      label: "Bonds",
      levels: {
        cautious: { expectedAnnualReturn: 0.015, annualVolatility: 0.08, explanation: "Like one of the weaker 20-year stretches." },
        middle: { expectedAnnualReturn: 0.035, annualVolatility: 0.07, explanation: "Like a typical 20-year stretch." },
        hopeful: { expectedAnnualReturn: 0.055, annualVolatility: 0.07, explanation: "Like one of the stronger 20-year stretches." },
      },
    },
    {
      kind: "cash",
      sourceAssetId: "us_tbill_3m",
      label: "Cash",
      levels: {
        cautious: { expectedAnnualReturn: 0.005, annualVolatility: 0.01, explanation: "Like one of the weaker 20-year stretches." },
        middle: { expectedAnnualReturn: 0.02, annualVolatility: 0.01, explanation: "Like a typical 20-year stretch." },
        hopeful: { expectedAnnualReturn: 0.04, annualVolatility: 0.01, explanation: "Like one of the stronger 20-year stretches." },
      },
    },
  ],
  correlation: [
    [1, 0.1, 0],
    [0.1, 1, 0.2],
    [0, 0.2, 1],
  ],
  checksumSha256: "0".repeat(64),
};

export function createMockData(): DataApi {
  const uploads = new Map<string, UploadedDataset>();
  return {
    async listSnapshots() {
      return MANIFEST;
    },
    async loadSnapshot(snapshotId) {
      const entry = MANIFEST.find((e) => e.snapshotId === snapshotId);
      if (!entry) throw new Error(`Snapshot ${snapshotId} is not in the manifest.`);
      const ms = months(entry.period.start, entry.period.end);
      const rand = normalSource(mulberry32(7));
      const snapshot: Snapshot = {
        snapshotId,
        createdAt: "2026-11-01T00:00:00Z",
        frequency: "monthly",
        period: entry.period,
        months: ms,
        assets: entry.assets.map((a, i) => ({
          id: a.id,
          label: a.label,
          source: FRED_LICENSE,
          transform: "Synthetic monthly total returns (mock)",
          licenseStatus: i === 0 ? ("cleared" as const) : ("development-only" as const),
          ...(i === 1 ? { caveats: ["Mock caveat: monthly average prices understate volatility."] } : {}),
          returns: ms.map(() => 0.002 + i * 0.001 + rand() * (0.002 + i * 0.015)),
        })),
        inflation: { source: FRED_LICENSE, values: ms.map(() => 0.002 + rand() * 0.002) },
        checksumSha256: "0".repeat(64),
      };
      return snapshot;
    },
    async parseReturnsCsv(file, fileName) {
      const name = fileName ?? (typeof file === "string" ? "upload.csv" : file.name);
      const text = typeof file === "string" ? file : await file.text();
      const { header, rows, warnings } = parseCsvText(text, name);
      const dates: string[] = [];
      const cols: number[][] = header.slice(1).map(() => []);
      rows.forEach((row, r) => {
        const line = r + 2;
        const d = row[0] ?? "";
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(d)) throw new Error(`${name}, line ${line}: "${d}" is not a YYYY-MM date.`);
        if (dates.length && d <= dates[dates.length - 1]!) throw new Error(`${name}, line ${line}: dates must be in increasing order.`);
        dates.push(d);
        header.slice(1).forEach((h, c) => {
          const v = Number(row[c + 1]);
          if (row[c + 1] === undefined || row[c + 1] === "" || !Number.isFinite(v))
            throw new Error(`${name}, line ${line}: the value for "${h}" is not a number.`);
          if (v <= -1 || v > 1) throw new Error(`${name}, line ${line}: ${v} for "${h}" is outside the plausible range for a monthly return.`);
          cols[c]!.push(v);
        });
      });
      if (dates.length < 120) warnings.push(`The file covers ${dates.length} months. With fewer than 10 years (120 months), the bootstrap has few distinct stretches of history to draw from.`);
      const inflIdx = header.findIndex((h, i) => i > 0 && h.toLowerCase() === "inflation");
      const checksumSha256 = await sha256Hex(text);
      const source = { name: "User upload", url: "", retrieved: new Date().toISOString().slice(0, 10), license: "Provided by the user" };
      const dataset: UploadedDataset = {
        fileName: name,
        snapshotId: `upload-${checksumSha256.slice(0, 12)}`,
        createdAt: new Date().toISOString(),
        frequency: "monthly",
        period: { start: dates[0]!, end: dates[dates.length - 1]! },
        months: dates,
        assets: header
          .map((h, i) => ({ h, i }))
          .filter(({ i }) => i > 0 && i !== inflIdx)
          .map(({ h, i }) => ({ id: h, label: h.replace(/_/g, " "), source, transform: "As uploaded", returns: cols[i - 1]! })),
        inflation: inflIdx > 0 ? { source, values: cols[inflIdx - 1]! } : undefined,
        checksumSha256,
      };
      uploads.set(checksumSha256, dataset);
      return { dataset, warnings };
    },
    getUploadedDataset(checksum) {
      return uploads.get(checksum);
    },
    async loadPresets() {
      return structuredClone(MOCK_PRESETS);
    },
  };
}
