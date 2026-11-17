import type { Snapshot, SnapshotManifestEntry } from "../contracts/types";
import {
  assertNoForbiddenKeys,
  displayText,
  hasOnlyKeys,
  isPlainObject,
  isSafeLabel,
  isSafeUrl,
  stripUnsafeChars,
} from "./sanitize";
import { sha256Hex } from "./sha256";

const ZERO = "0".repeat(64);
const CHECKSUM_RE = /"checksumSha256":"([0-9a-f]{64})"/g;

/**
 * Checksum rule shared with data-pipeline/mcdata/snapshot.py:
 * SHA-256 of the file's exact bytes with the checksum's own value replaced by 64 zeros.
 * Snapshot files are pure ASCII, so the decoded text re-encodes to the same bytes.
 */
export async function verifySnapshotChecksum(text: string): Promise<boolean> {
  // Also used for presets files (same rule, data-pipeline/mcdata/presets.py).
  const found = [...text.matchAll(CHECKSUM_RE)];
  if (found.length !== 1) return false;
  const stated = found[0]![1]!;
  const zeroed = text.replace(`"checksumSha256":"${stated}"`, `"checksumSha256":"${ZERO}"`);
  return (await sha256Hex(zeroed)) === stated;
}

const MAX_FILE_CHARS = 20_000_000;
const MAX_MONTHS = 20_000;
const MAX_ASSETS = 50;
const MAX_TEXT = 5_000;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const SNAPSHOT_ID_RE = /^[A-Za-z0-9._-]{1,64}$/;
const ASSET_ID_RE = /^[A-Za-z0-9_]{1,64}$/;
const FILE_RE = /^snapshot-[A-Za-z0-9._-]{1,64}\.json$/;

const isNumArray = (x: unknown, n: number) =>
  Array.isArray(x) && x.length === n && x.every((v) => typeof v === "number" && Number.isFinite(v));
/** Plain text without control/bidi/zero-width characters, within a length limit. */
export const isText = (x: unknown, max = MAX_TEXT): x is string =>
  typeof x === "string" && x.length <= max && stripUnsafeChars(x) === x.normalize("NFC");
/** Ids become object keys (PortfolioSpec.weights), so Object.prototype member names are refused. */
export const isAssetId = (x: unknown): x is string =>
  typeof x === "string" && ASSET_ID_RE.test(x) && !(x in Object.prototype);
export const isLabel = (x: unknown): x is string => typeof x === "string" && x.length <= 200 && isSafeLabel(x);
const isPeriod = (p: unknown): p is { start: string; end: string } =>
  isPlainObject(p) &&
  hasOnlyKeys(p, ["start", "end"]) &&
  typeof p.start === "string" &&
  typeof p.end === "string" &&
  MONTH_RE.test(p.start) &&
  MONTH_RE.test(p.end) &&
  p.start <= p.end;

const MANIFEST_KEYS = ["snapshotId", "file", "period", "assets", "status", "description"] as const;
/** Optional manifest fields added in iteration 3 (proposed for SnapshotManifestEntry in the contract). */
const OPTIONAL_MANIFEST_KEYS = ["isDefault", "presetsFile"] as const;

/**
 * Manifest entry with the iteration-3 fields: `isDefault` (D7: the snapshot the UI starts with; at most one,
 * and only a current one) and `presetsFile` (D8: `presets-<snapshotId>.json`, the beginner presets derived from it).
 */
export type ManifestEntry = SnapshotManifestEntry & { isDefault?: boolean; presetsFile?: string };

/** The snapshot the UI should pick by default: the entry flagged `isDefault`, else the first current one. */
export function defaultSnapshot(entries: readonly SnapshotManifestEntry[]): ManifestEntry | undefined {
  const list = entries as readonly ManifestEntry[];
  return list.find((e) => e.isDefault === true) ?? list.find((e) => e.status === "current");
}

/** Strict shape check of data/manifest.json (contract SnapshotManifestEntry[]); throws a readable Error. */
export function parseManifest(text: string): ManifestEntry[] {
  const bad = (why: string) => new Error(`The data manifest (data/manifest.json) ${why}.`);
  if (text.length > MAX_FILE_CHARS) throw bad("is too large");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw bad("is not valid JSON");
  }
  try {
    assertNoForbiddenKeys(raw);
  } catch (e) {
    throw bad(`is invalid: ${(e as Error).message}`);
  }
  if (!Array.isArray(raw) || raw.length > 1000) throw bad("is not a list of snapshots");
  const ids = new Set<string>();
  let defaults = 0;
  for (const e of raw) {
    if (!isPlainObject(e) || !hasOnlyKeys(e, [...MANIFEST_KEYS, ...OPTIONAL_MANIFEST_KEYS]) || !MANIFEST_KEYS.every((k) => k in e)) {
      throw bad("has an invalid entry");
    }
    if (typeof e.snapshotId !== "string" || !SNAPSHOT_ID_RE.test(e.snapshotId)) throw bad("has an invalid snapshot id");
    if (ids.has(e.snapshotId)) throw bad(`lists snapshot ${e.snapshotId} twice`);
    ids.add(e.snapshotId);
    if (typeof e.file !== "string" || !FILE_RE.test(e.file) || e.file.includes("..")) {
      throw bad(`lists an unexpected file name: ${displayText(String(e.file))}`);
    }
    if (!isPeriod(e.period)) throw bad(`has an invalid period for ${e.snapshotId}`);
    if (e.status !== "current" && e.status !== "superseded") throw bad(`has an invalid status for ${e.snapshotId}`);
    if (!isText(e.description)) throw bad(`has an invalid description for ${e.snapshotId}`);
    if (e.isDefault !== undefined) {
      if (typeof e.isDefault !== "boolean") throw bad(`has an invalid default flag for ${e.snapshotId}`);
      if (e.isDefault && e.status !== "current") throw bad(`marks the superseded snapshot ${e.snapshotId} as default`);
      if (e.isDefault && ++defaults > 1) throw bad("marks more than one snapshot as default");
    }
    if (e.presetsFile !== undefined && e.presetsFile !== `presets-${e.snapshotId}.json`) {
      throw bad(`lists an unexpected presets file for ${e.snapshotId}: ${displayText(String(e.presetsFile))}`);
    }
    const assets = e.assets;
    if (!Array.isArray(assets) || assets.length === 0 || assets.length > MAX_ASSETS) {
      throw bad(`has invalid assets for ${e.snapshotId}`);
    }
    const assetIds = new Set<string>();
    for (const a of assets) {
      if (!isPlainObject(a) || !hasOnlyKeys(a, ["id", "label"]) || !isAssetId(a.id) || !isLabel(a.label) || assetIds.has(a.id)) {
        throw bad(`has an invalid asset in ${e.snapshotId}`);
      }
      assetIds.add(a.id);
    }
  }
  return raw as ManifestEntry[];
}

const LICENSE_KEYS = ["name", "url", "retrieved", "license", "licenseUrl", "attribution"];

function isLicenseInfo(x: unknown): boolean {
  return (
    isPlainObject(x) &&
    hasOnlyKeys(x, LICENSE_KEYS) &&
    isText(x.name, 1000) &&
    isSafeUrl(x.url) &&
    typeof x.retrieved === "string" &&
    DAY_RE.test(x.retrieved) &&
    isText(x.license, 2000) &&
    (x.licenseUrl === undefined || (x.licenseUrl !== "" && isSafeUrl(x.licenseUrl))) &&
    (x.attribution === undefined || isText(x.attribution, 2000))
  );
}

const SNAPSHOT_KEYS = ["snapshotId", "createdAt", "frequency", "period", "months", "assets", "inflation", "checksumSha256"];
const ASSET_KEYS = ["id", "label", "source", "transform", "licenseStatus", "caveats", "returns"];

/** Verifies checksum and a strict shape (contract Snapshot); throws a readable Error. */
export async function parseSnapshot(text: string, expectedId: string): Promise<Snapshot> {
  const name = displayText(expectedId, 64);
  const bad = (why: string) => new Error(`Snapshot ${name} is invalid: ${why}.`);
  if (text.length > MAX_FILE_CHARS) throw bad("the file is too large");
  if (!(await verifySnapshotChecksum(text))) {
    throw new Error(`Snapshot ${name} failed its checksum check: the file is damaged or was changed.`);
  }
  let s: unknown;
  try {
    s = JSON.parse(text);
    assertNoForbiddenKeys(s);
  } catch (e) {
    throw bad((e as Error).message);
  }
  if (!isPlainObject(s)) throw bad("not an object");
  if (!hasOnlyKeys(s, SNAPSHOT_KEYS)) throw bad("it has unknown fields");
  if (s.snapshotId !== expectedId) throw bad(`it contains snapshot ${displayText(String(s.snapshotId), 64)}`);
  if (typeof s.createdAt !== "string" || !ISO_RE.test(s.createdAt)) throw bad("createdAt is not an ISO date-time");
  if (s.frequency !== "monthly") throw bad("frequency is not monthly");
  const months = s.months;
  if (
    !Array.isArray(months) ||
    months.length === 0 ||
    months.length > MAX_MONTHS ||
    !months.every((m, i) => typeof m === "string" && MONTH_RE.test(m) && (i === 0 || m > (months[i - 1] as string)))
  ) {
    throw bad("months are missing, malformed or not in increasing order");
  }
  const n = months.length;
  if (!isPeriod(s.period) || s.period.start !== months[0] || s.period.end !== months[n - 1]) {
    throw bad("period does not match months");
  }
  if (!Array.isArray(s.assets) || s.assets.length === 0 || s.assets.length > MAX_ASSETS) throw bad("no assets");
  const ids = new Set<string>();
  for (const a of s.assets) {
    if (!isPlainObject(a) || !hasOnlyKeys(a, ASSET_KEYS)) throw bad("an asset has unknown fields");
    if (!isAssetId(a.id) || ids.has(a.id)) throw bad("an asset id is missing, malformed or repeated");
    ids.add(a.id);
    if (!isLabel(a.label)) throw bad(`asset ${a.id} has an unsafe or missing label`);
    if (!isLicenseInfo(a.source)) throw bad(`asset ${a.id} has a malformed source`);
    if (!isText(a.transform)) throw bad(`asset ${a.id} has a malformed transform text`);
    if (!isNumArray(a.returns, n)) throw bad("an asset's returns do not match the months");
    if (a.licenseStatus !== undefined && a.licenseStatus !== "development-only" && a.licenseStatus !== "cleared") {
      throw bad(`asset ${a.id} has an unknown license status`);
    }
    if (
      a.caveats !== undefined &&
      !(Array.isArray(a.caveats) && a.caveats.length <= 20 && a.caveats.every((c) => isText(c, 2000)))
    ) {
      throw bad(`asset ${a.id} has malformed caveats`);
    }
  }
  if (
    s.inflation !== undefined &&
    (!isPlainObject(s.inflation) ||
      !hasOnlyKeys(s.inflation, ["source", "values"]) ||
      !isLicenseInfo(s.inflation.source) ||
      !isNumArray(s.inflation.values, n))
  ) {
    throw bad("inflation values do not match the months");
  }
  return s as unknown as Snapshot;
}
