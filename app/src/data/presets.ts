// Beginner presets (iteration 3, D8): strict validation of data/presets-<snapshotId>.json
// (contract PresetSet, written by data-pipeline/mcdata/presets.py). Same approach as snapshots:
// size cap, checksum, no forbidden keys, only known fields, safe text, then a freshly built object.

import type { PresetAssetKind, PresetLevel, PresetSet } from "../contracts/types";
import { assertNoForbiddenKeys, displayText, hasOnlyKeys, isPlainObject } from "./sanitize";
import { isAssetId, isLabel, isText, verifySnapshotChecksum } from "./snapshots";

const MAX_FILE_CHARS = 200_000;
const KINDS: readonly PresetAssetKind[] = ["stocks", "bonds", "cash"];
const LEVELS: readonly PresetLevel[] = ["cautious", "middle", "hopeful"];
const TOP_KEYS = ["schemaVersion", "snapshotId", "method", "disclosure", "basis", "assets", "correlation", "checksumSha256"];
const ASSET_KEYS = ["kind", "sourceAssetId", "label", "levels"];
const LEVEL_KEYS = ["expectedAnnualReturn", "annualVolatility", "explanation"];
const SYMMETRY_TOL = 1e-9;

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isNonEmptyText = (x: unknown, max: number): x is string => isText(x, max) && x.trim() !== "";

/** Cholesky with a small tolerance: a usable correlation matrix must be positive semidefinite. */
function isPositiveSemidefinite(m: number[][], tol = 1e-9): boolean {
  const n = m.length;
  const L = m.map(() => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = m[i]![j]!;
      for (let k = 0; k < j; k++) s -= L[i]![k]! * L[j]![k]!;
      if (i === j) {
        if (s < -tol) return false;
        L[i]![i] = Math.sqrt(Math.max(s, 0));
      } else {
        L[i]![j] = L[j]![j]! > tol ? s / L[j]![j]! : 0;
      }
    }
  }
  return true;
}

function isCorrelation(c: unknown, n: number): c is number[][] {
  if (!Array.isArray(c) || c.length !== n) return false;
  if (!c.every((row) => Array.isArray(row) && row.length === n && row.every((v) => isNum(v) && v >= -1 && v <= 1))) return false;
  const m = c as number[][];
  for (let i = 0; i < n; i++) {
    if (m[i]![i] !== 1) return false;
    for (let j = 0; j < i; j++) if (Math.abs(m[i]![j]! - m[j]![i]!) > SYMMETRY_TOL) return false;
  }
  return isPositiveSemidefinite(m);
}

/**
 * Verifies checksum and a strict shape (contract PresetSet); throws a readable Error.
 * `snapshotId` is the manifest entry the file belongs to; `snapshotAssetIds` its asset ids.
 */
export async function parsePresets(text: string, snapshotId: string, snapshotAssetIds: readonly string[]): Promise<PresetSet> {
  const name = displayText(snapshotId, 64);
  const bad = (why: string) => new Error(`The beginner presets for snapshot ${name} are invalid: ${why}.`);
  if (text.length > MAX_FILE_CHARS) throw bad("the file is too large");
  if (!(await verifySnapshotChecksum(text))) {
    throw new Error(`The beginner presets for snapshot ${name} failed their checksum check: the file is damaged or was changed.`);
  }
  let p: unknown;
  try {
    p = JSON.parse(text);
    assertNoForbiddenKeys(p);
  } catch (e) {
    throw bad((e as Error).message);
  }
  if (!isPlainObject(p) || !hasOnlyKeys(p, TOP_KEYS)) throw bad("it has unknown fields");
  if (p.schemaVersion !== 1) throw bad("unsupported schema version");
  if (p.snapshotId !== snapshotId) throw bad(`they belong to a different snapshot (${displayText(String(p.snapshotId), 64)})`);
  if (!isNonEmptyText(p.method, 3000)) throw bad("the method text is missing or unsafe");
  if (!isNonEmptyText(p.disclosure, 1000)) throw bad("the disclosure is missing or unsafe");
  if (p.basis !== "real") throw bad("the basis must be real (inflation-adjusted)");
  if (typeof p.checksumSha256 !== "string") throw bad("checksum missing");

  const rawAssets = p.assets;
  if (!Array.isArray(rawAssets) || rawAssets.length === 0 || rawAssets.length > KINDS.length) throw bad("the assets list is empty or too long");
  const kinds = new Set<string>();
  const assets: PresetSet["assets"] = [];
  for (const a of rawAssets) {
    if (!isPlainObject(a) || !hasOnlyKeys(a, ASSET_KEYS)) throw bad("an asset has unknown fields");
    if (typeof a.kind !== "string" || !KINDS.includes(a.kind as PresetAssetKind) || kinds.has(a.kind)) {
      throw bad("an asset kind is unknown or repeated");
    }
    const kind = a.kind as PresetAssetKind;
    kinds.add(kind);
    if (!isAssetId(a.sourceAssetId) || !snapshotAssetIds.includes(a.sourceAssetId)) throw bad(`the ${kind} source asset is not in the snapshot`);
    if (!isLabel(a.label)) throw bad(`the ${kind} label is missing or unsafe`);
    const lv = a.levels;
    if (!isPlainObject(lv) || !hasOnlyKeys(lv, LEVELS) || !LEVELS.every((l) => l in lv)) throw bad(`the ${kind} levels are incomplete`);
    const levels = {} as PresetSet["assets"][number]["levels"];
    for (const l of LEVELS) {
      const v = lv[l];
      if (!isPlainObject(v) || !hasOnlyKeys(v, LEVEL_KEYS)) throw bad(`the ${kind} ${l} level has unknown fields`);
      // Same bounds as the simulation's validation of user assumptions (app/src/sim/validate.ts).
      if (!isNum(v.expectedAnnualReturn) || v.expectedAnnualReturn <= -0.5 || v.expectedAnnualReturn > 0.5) {
        throw bad(`the ${kind} ${l} return is not a number between -50% and 50%`);
      }
      if (!isNum(v.annualVolatility) || v.annualVolatility < 0 || v.annualVolatility > 1) {
        throw bad(`the ${kind} ${l} volatility is not a number between 0% and 100%`);
      }
      if (!isNonEmptyText(v.explanation, 1000)) throw bad(`the ${kind} ${l} explanation is missing or unsafe`);
      levels[l] = { expectedAnnualReturn: v.expectedAnnualReturn, annualVolatility: v.annualVolatility, explanation: v.explanation };
    }
    if (!(levels.cautious.expectedAnnualReturn <= levels.middle.expectedAnnualReturn && levels.middle.expectedAnnualReturn <= levels.hopeful.expectedAnnualReturn)) {
      throw bad(`the ${kind} returns are not in cautious ≤ middle ≤ hopeful order`);
    }
    assets.push({ kind, sourceAssetId: a.sourceAssetId, label: a.label, levels });
  }
  if (!isCorrelation(p.correlation, assets.length)) {
    throw bad("the correlation matrix is not a valid symmetric matrix with ones on the diagonal");
  }
  return {
    schemaVersion: 1,
    snapshotId,
    method: p.method,
    disclosure: p.disclosure,
    basis: "real",
    assets,
    correlation: p.correlation.map((row) => [...row]),
    checksumSha256: p.checksumSha256,
  };
}
