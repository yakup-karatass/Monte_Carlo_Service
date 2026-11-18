// CSV upload parser (docs/data_sources.md section 8, ADR-015). Runs only in the browser; nothing is uploaded.
//
// Format: first column `date` (YYYY-MM, or YYYY-MM-DD with the day ignored), then one column per
// asset with monthly decimal total returns, optionally a column named `inflation`.
// Comma, semicolon or tab separated (detected from the header row). Errors are thrown as Error
// with a message meant for the user; softer problems come back as warnings.

import type { LicenseInfo, SnapshotAsset, UploadedDataset } from "../contracts/types";
import { FORBIDDEN_KEYS, displayText, isSafeLabel, looksLikeFormula, safeFileName } from "./sanitize";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 12_000; // 1,000 years of months
const MAX_COLUMNS = 50;
/** Longest accepted value cell (a monthly return or a date needs far fewer characters). */
export const MAX_CELL_CHARS = 64;
/** Longest accepted column name. */
export const MAX_LABEL_CHARS = 64;
const MIN_MONTHS = 12;
const RECOMMENDED_MONTHS = 120;
const SANITY = 0.6; // |monthly return| above this is unusual (same bound as the pipeline)
const INFLATION_SANITY = 0.05;

const NUMBER_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const DATE_RE = /^(\d{4})-(\d{2})(-\d{2})?$/;

function nextMonth(m: string): string {
  let y = Number(m.slice(0, 4));
  let mo = Number(m.slice(5, 7)) + 1;
  if (mo > 12) {
    mo = 1;
    y++;
  }
  return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}`;
}

function monthsBetween(a: string, b: string): number {
  return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + (Number(b.slice(5, 7)) - Number(a.slice(5, 7)));
}

function splitRow(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"' && cur.trim() === "") {
      quoted = true;
      cur = "";
    } else if (ch === delim) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (quoted) throw new Error("a quote (\") is opened but never closed");
  out.push(cur.trim());
  return out;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function slug(label: string, index: number): string {
  const s = label
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!s) return `asset_${index}`;
  // Ids become object keys (PortfolioSpec.weights): never shadow Object.prototype members.
  return s in Object.prototype ? `${s}_asset` : s;
}

interface Column {
  label: string;
  isInflation: boolean;
  values: number[];
  converted: boolean;
}

function splitLine(line: string, delim: string, no: number): string[] {
  try {
    return splitRow(line, delim);
  } catch (e) {
    throw new Error(`Line ${no}: ${(e as Error).message}.`);
  }
}

export function parseReturnsCsvText(
  text: string,
  rawFileName: string,
  checksumSha256: string,
  now: Date = new Date(),
): { dataset: UploadedDataset; warnings: string[] } {
  const fileName = safeFileName(rawFileName);
  const warnings: string[] = [];
  const lines = text
    .replace(/^﻿/, "")
    .split(/\r\n|\n|\r/)
    .map((content, i) => ({ content, no: i + 1 }))
    .filter((l) => l.content.trim() !== "");
  if (lines.length === 0) throw new Error("The file is empty.");

  // ----- header -----
  const headerLine = lines[0]!.content;
  const delim = headerLine.includes(",") ? "," : headerLine.includes(";") ? ";" : headerLine.includes("\t") ? "\t" : ",";
  const header = splitLine(headerLine, delim, 1);
  if (header[0]!.toLowerCase() !== "date") {
    throw new Error(
      `The first column must be named "date" (found "${displayText(header[0]!)}"). Expected a header like: date,asset_1,asset_2,inflation`,
    );
  }
  if (header.length < 2) throw new Error("Add at least one column of returns after the date column.");
  if (header.length - 1 > MAX_COLUMNS) throw new Error(`The file has ${header.length - 1} data columns; the limit is ${MAX_COLUMNS}.`);
  const seen = new Set<string>();
  header.slice(1).forEach((h, i) => {
    const col = `Column ${i + 2}`;
    if (h === "") throw new Error(`${col} has no name in the header row.`);
    if (h.length > MAX_LABEL_CHARS) throw new Error(`${col}'s name is longer than ${MAX_LABEL_CHARS} characters.`);
    if (looksLikeFormula(h)) {
      throw new Error(`${col}'s name cannot start with =, +, -, @ or a tab: spreadsheets treat such text as a formula. Rename the column.`);
    }
    if (!isSafeLabel(h)) {
      throw new Error(`${col}'s name contains characters that are not allowed (control or invisible characters, < or >). Rename the column.`);
    }
    const k = h.toLowerCase();
    if (FORBIDDEN_KEYS.has(k)) throw new Error(`${col} cannot be named "${k}". Rename the column.`);
    if (seen.has(k)) throw new Error(`The column "${h}" appears twice in the header row.`);
    seen.add(k);
  });
  const columns: Column[] = header.slice(1).map((label) => ({
    label,
    isInflation: label.toLowerCase() === "inflation",
    values: [],
    converted: false,
  }));
  if (columns.every((c) => c.isInflation)) throw new Error("Add at least one column of returns besides inflation.");

  // ----- rows -----
  const rows = lines.slice(1);
  if (rows.length > MAX_ROWS) throw new Error(`The file has ${rows.length} rows; the limit is ${MAX_ROWS}.`);
  let months: string[] = [];
  let prev: { month: string; no: number } | undefined;
  let percentSigns = false;
  for (const { content, no } of rows) {
    const f = splitLine(content, delim, no);
    const long = f.findIndex((x) => x.length > MAX_CELL_CHARS);
    if (long >= 0) throw new Error(`Line ${no}, column ${long + 1}: the value is too long (over ${MAX_CELL_CHARS} characters).`);
    if (f.length !== header.length) {
      throw new Error(`Line ${no} has ${f.length} values but the header has ${header.length} columns.`);
    }
    const dm = DATE_RE.exec(f[0]!);
    const mo = dm ? Number(dm[2]) : 0;
    if (!dm || mo < 1 || mo > 12) {
      throw new Error(`Line ${no}: "${displayText(f[0]!)}" is not a month in the format YYYY-MM (for example 2005-01).`);
    }
    const month = `${dm[1]}-${dm[2]}`;
    if (prev && month === prev.month) throw new Error(`Line ${no}: month ${month} appears twice.`);
    if (prev && month < prev.month) {
      throw new Error(`Line ${no}: ${month} comes after ${prev.month} (line ${prev.no}). Sort the rows from oldest to newest.`);
    }
    prev = { month, no };
    months.push(month);
    columns.forEach((col, c) => {
      let raw = f[c + 1]!;
      const where = `Line ${no}, column "${col.label}"`;
      if (raw === "") throw new Error(`${where}: the value is empty. Every month needs a value in every column.`);
      let scale = 1;
      if (raw.endsWith("%")) {
        raw = raw.slice(0, -1).trim();
        scale = 0.01;
        percentSigns = true;
      }
      const num = NUMBER_RE.test(raw) ? Number(raw) * scale : NaN;
      if (!Number.isFinite(num)) {
        if (/^[+-]?\d*,\d+$/.test(raw)) {
          throw new Error(`${where}: "${raw}" is not a number. Use a dot as the decimal separator (for example 0.012).`);
        }
        if (looksLikeFormula(raw) && !/^[+-]?[\d.]/.test(raw)) {
          throw new Error(`${where}: the value is not a number (it looks like a spreadsheet formula).`);
        }
        throw new Error(`${where}: "${displayText(f[c + 1]!)}" is not a number.`);
      }
      col.values.push(num);
    });
  }
  if (months.length < MIN_MONTHS) {
    throw new Error(`The file has ${months.length} months of data; at least ${MIN_MONTHS} months are needed.`);
  }
  if (percentSigns) warnings.push("Values with a % sign were read as percentages (1.5% = 0.015).");

  // ----- classify columns: returns, price/index levels, gross returns -----
  for (const col of columns) {
    const v = col.values;
    const med = median(v);
    const allPositive = v.every((x) => x > 0);
    if (allPositive && med >= 2) {
      col.converted = true;
      continue;
    }
    if (allPositive && v.every((x) => x > 0.5 && x < 1.5) && med >= 0.9 && med <= 1.1) {
      throw new Error(
        `Column "${col.label}" looks like gross returns (1 + r) or prices close to 1 (median ${med}). ` +
          "Provide monthly returns as decimals, for example 0.012 for +1.2%.",
      );
    }
  }
  if (columns.some((c) => c.converted)) {
    for (const col of columns) {
      if (col.converted) {
        const v = col.values;
        col.values = v.slice(1).map((x, i) => x / v[i]! - 1);
        warnings.push(
          col.isInflation
            ? `The inflation column looks like an index level (such as CPI); it was converted to monthly inflation rates.`
            : `Column "${col.label}" looks like price levels; it was converted to monthly returns (P_t / P_t-1 - 1). ` +
                "Price-only data understate total returns if dividends are excluded.",
        );
      } else {
        col.values = col.values.slice(1);
      }
    }
    warnings.push(`Because of the conversion from levels, the first month (${months[0]}) has no return and was dropped.`);
    months = months.slice(1);
  }

  // ----- value checks -----
  for (const col of columns) {
    const v = col.values;
    const big = v.findIndex((x) => Math.abs(x) > 1);
    const percentError = () =>
      new Error(
        `Column "${col.label}" has values above 100% a month (for example ${v[big]} in ${months[big]}). ` +
          "Returns must be decimals: 1.5% is 0.015, not 1.5.",
      );
    // Typical magnitude above 10% a month: almost certainly percentages, even if some are below -100.
    if (big >= 0 && median(v.map(Math.abs)) > 0.1) throw percentError();
    for (let i = 0; i < v.length; i++) {
      if (v[i]! <= -1) {
        throw new Error(
          `Column "${col.label}", ${months[i]}: ${v[i]} is a loss of more than 100%, which is impossible for a monthly ${col.isInflation ? "inflation rate" : "return"}.`,
        );
      }
    }
    if (big >= 0) throw percentError();
    const limit = col.isInflation ? INFLATION_SANITY : SANITY;
    const out = v.map((x, i) => ({ x, i })).filter(({ x }) => Math.abs(x) > limit);
    if (out.length > 0) {
      const first = out[0]!;
      warnings.push(
        `Column "${col.label}", ${months[first.i]}: ${first.x} is outside the usual range of -${limit * 100}% to +${limit * 100}% a month` +
          (out.length > 1 ? ` (${out.length} such values)` : "") +
          ". Check the data.",
      );
    } else if (!col.isInflation && median(v.map(Math.abs)) > 0.05) {
      warnings.push(`Column "${col.label}": typical monthly values are above 5%. If these are percentages, divide them by 100.`);
    }
  }

  // ----- gaps and length -----
  const gaps: string[] = [];
  for (let i = 1; i < months.length; i++) {
    if (months[i] !== nextMonth(months[i - 1]!)) {
      gaps.push(`between ${months[i - 1]} and ${months[i]} (${monthsBetween(months[i - 1]!, months[i]!) - 1} months)`);
    }
  }
  if (gaps.length > 0) {
    warnings.push(
      `Months are missing ${gaps.slice(0, 3).join(", ")}${gaps.length > 3 ? ` and in ${gaps.length - 3} more places` : ""}. ` +
        "The rows are used as if they were consecutive months.",
    );
  }
  if (months.length < RECOMMENDED_MONTHS) {
    warnings.push(
      `The file covers ${months.length} months. With less than 10 years (120 months), the bootstrap model has few blocks to resample, so its results are less reliable.`,
    );
  }

  // ----- assemble -----
  const source: LicenseInfo = {
    name: "User upload",
    url: "",
    retrieved: now.toISOString().slice(0, 10),
    license: "Provided by the user; the user is responsible for the data's license.",
    attribution: `File: ${fileName}`,
  };
  const ids = new Set<string>();
  const assets: SnapshotAsset[] = [];
  let inflation: UploadedDataset["inflation"];
  columns.forEach((col, i) => {
    if (col.isInflation) {
      inflation = { source, values: col.values };
      return;
    }
    let id = slug(col.label, i + 1);
    for (let k = 2; ids.has(id); k++) id = `${slug(col.label, i + 1)}_${k}`;
    ids.add(id);
    assets.push({
      id,
      label: col.label,
      source,
      transform: col.converted
        ? "Converted from price levels in the upload: r_t = P_t / P_{t-1} - 1 (excludes dividends unless the prices include them)."
        : "As uploaded: monthly decimal total returns (assumed, not verified).",
      returns: col.values,
    });
  });

  const dataset: UploadedDataset = {
    fileName,
    snapshotId: `upload-${checksumSha256.slice(0, 12)}`,
    createdAt: now.toISOString(),
    frequency: "monthly",
    period: { start: months[0]!, end: months[months.length - 1]! },
    months,
    assets,
    ...(inflation ? { inflation } : {}),
    checksumSha256,
  };
  return { dataset, warnings };
}
