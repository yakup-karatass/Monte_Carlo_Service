// Browser-side data API (DataApi in contracts/types.ts).
// - Bundled snapshots: fetched from <BASE_URL>data/, cached in memory, checksum-verified.
// - CSV uploads: parsed in the browser only (ADR-015), kept in memory for the session.
// Returned objects are shared cache entries: treat them as read-only.

import type { DataApi, PresetSet, Snapshot, UploadedDataset } from "../contracts/types";
import { MAX_UPLOAD_BYTES, parseReturnsCsvText } from "./csv";
import { safeFileName } from "./sanitize";
import { sha256Hex } from "./sha256";
import { parsePresets } from "./presets";
import { defaultSnapshot, parseManifest, parseSnapshot, type ManifestEntry } from "./snapshots";

export { defaultSnapshot } from "./snapshots";

export interface DataApiOptions {
  /** Defaults to globalThis.fetch. */
  fetch?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  /** Base URL of the app; data lives at `${baseUrl}data/`. Defaults to Vite's BASE_URL. */
  baseUrl?: string;
}

function defaultBase(): string {
  const raw = import.meta.env?.BASE_URL ?? "/";
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return raw;
  // Vite base "./" is relative to the page. In a worker there is no document, and
  // self.location is the worker script's URL, so prefer resolving data on the main thread.
  const page = globalThis.document?.baseURI ?? globalThis.location?.href ?? "http://localhost/";
  return new URL(raw, page).href;
}

export function createDataApi(options: DataApiOptions = {}): DataApi {
  const fetchFn = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));
  const base = () => options.baseUrl ?? defaultBase();
  let manifestPromise: Promise<ManifestEntry[]> | undefined;
  let presetsPromise: Promise<PresetSet> | undefined;
  const snapshots = new Map<string, Promise<Snapshot>>();
  const uploads = new Map<string, UploadedDataset>();

  async function fetchText(path: string): Promise<string> {
    const url = new URL(path, base()).href;
    let res: Response;
    try {
      res = await fetchFn(url);
    } catch (e) {
      throw new Error(`Could not download ${path}: ${(e as Error).message}`);
    }
    if (!res.ok) throw new Error(`Could not download ${path} (HTTP ${res.status}).`);
    return res.text();
  }

  function manifest(): Promise<ManifestEntry[]> {
    if (!manifestPromise) {
      manifestPromise = fetchText("data/manifest.json").then(parseManifest);
      manifestPromise.catch(() => (manifestPromise = undefined)); // allow a retry later
    }
    return manifestPromise;
  }

  return {
    async listSnapshots() {
      return [...(await manifest())];
    },

    loadSnapshot(snapshotId) {
      let p = snapshots.get(snapshotId);
      if (!p) {
        p = (async () => {
          const entry = (await manifest()).find((e) => e.snapshotId === snapshotId);
          if (!entry) throw new Error(`Snapshot "${snapshotId}" is not in the manifest.`);
          return parseSnapshot(await fetchText(`data/${entry.file}`), snapshotId);
        })();
        snapshots.set(snapshotId, p);
        p.catch(() => snapshots.delete(snapshotId));
      }
      return p;
    },

    async parseReturnsCsv(file, fileName) {
      const name = safeFileName(fileName ?? (typeof file === "string" ? "upload.csv" : file.name || "upload.csv"));
      let bytes: Uint8Array;
      let text: string;
      if (typeof file === "string") {
        text = file;
        bytes = new TextEncoder().encode(file);
      } else {
        if (file.size > MAX_UPLOAD_BYTES) {
          throw new Error(`The file "${name}" is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
        }
        bytes = new Uint8Array(await file.arrayBuffer());
        try {
          text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        } catch {
          throw new Error(`The file "${name}" is not UTF-8 text. Save it as "CSV UTF-8" and try again.`);
        }
      }
      if (bytes.length > MAX_UPLOAD_BYTES) {
        throw new Error(`The file "${name}" is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
      }
      const checksum = await sha256Hex(bytes);
      const result = parseReturnsCsvText(text, name, checksum);
      uploads.set(checksum, result.dataset);
      return result;
    },

    getUploadedDataset(checksumSha256) {
      return uploads.get(checksumSha256);
    },

    loadPresets() {
      if (!presetsPromise) {
        presetsPromise = (async () => {
          const entries = await manifest();
          // The default snapshot's presets; else those of any current snapshot that has some.
          const def = defaultSnapshot(entries);
          const entry = def?.presetsFile ? def : entries.find((e) => e.status === "current" && e.presetsFile);
          if (!entry?.presetsFile) throw new Error("No beginner presets are bundled with this version of the app.");
          const text = await fetchText(`data/${entry.presetsFile}`);
          return parsePresets(text, entry.snapshotId, entry.assets.map((a) => a.id));
        })();
        presetsPromise.catch(() => (presetsPromise = undefined)); // allow a retry later
      }
      return presetsPromise;
    },
  };
}

export const data: DataApi = createDataApi();
