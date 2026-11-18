// Saved scenarios (ScenarioStore in contracts/types.ts; docs/architectural_design.md section 6.6).
// Raw IndexedDB, no dependency. Stores RunRequests and the last fingerprint only, never results.
// Never throws because storage is missing: if IndexedDB is unavailable (private windows, blocked
// storage, sandboxed iframes) or fails mid-session, it switches to an in-memory store for the rest
// of the session. Scenarios saved to IndexedDB before such a switch are not visible after it.

import type { RunRequest, SavedScenario, ScenarioStore } from "../contracts/types";
import { assertNoForbiddenKeys, hasOnlyKeys, isPlainObject, stripUnsafeChars } from "../data/sanitize";

export const DB_NAME = "risklens";
/** Bump when the schema changes and add a step to `upgrade`. */
export const DB_VERSION = 1;
const STORE = "scenarios";
const MAX_NAME = 200;
/** Upper bound on one stored request (JSON characters); real requests are a few KB. */
const MAX_REQUEST_CHARS = 256 * 1024;
const ID_RE = /^[A-Za-z0-9-]{8,64}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const FINGERPRINT_RE = /^[0-9a-f]{64}$/;
const RECORD_KEYS = ["id", "name", "savedAt", "request", "lastFingerprint"];
const TEMPLATES = ["goal", "compare"];
const DATA_KINDS = ["snapshot", "upload", "assumptions"];

/** Schema migrations. Each step runs once, in order; never edit a released step. */
function upgrade(db: IDBDatabase, oldVersion: number): void {
  if (oldVersion < 1) {
    const s = db.createObjectStore(STORE, { keyPath: "id" });
    s.createIndex("savedAt", "savedAt");
  }
  // if (oldVersion < 2) { ...next migration... }
}

export interface ScenarioStoreOptions {
  /** IndexedDB factory, or a getter (accessing it can throw). Pass undefined for "no IndexedDB". */
  indexedDB?: IDBFactory | (() => IDBFactory | undefined) | undefined;
  /** Give up opening after this long (some browsers never answer in private mode). */
  openTimeoutMs?: number;
  logger?: { warn: (...args: unknown[]) => void };
}

interface Backend {
  readonly persistent: boolean;
  put(s: SavedScenario): Promise<void>;
  get(id: string): Promise<unknown>;
  getAll(): Promise<unknown[]>;
  delete(id: string): Promise<void>;
}

function memoryBackend(): Backend {
  const rows = new Map<string, SavedScenario>();
  return {
    persistent: false,
    async put(s) {
      rows.set(s.id, structuredCloneJson(s));
    },
    async get(id) {
      const s = rows.get(id);
      return s && structuredCloneJson(s);
    },
    async getAll() {
      return [...rows.values()].map(structuredCloneJson);
    },
    async delete(id) {
      rows.delete(id);
    },
  };
}

function openDatabase(factory: IDBFactory, timeoutMs: number, warn: (...a: unknown[]) => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      reject(new Error(`IndexedDB did not open within ${timeoutMs} ms`));
    }, timeoutMs);
    const req = factory.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (ev) => {
      try {
        upgrade(req.result, (ev as IDBVersionChangeEvent).oldVersion);
      } catch (e) {
        req.transaction?.abort();
        clearTimeout(timer);
        settled = true;
        reject(e);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close(); // let a newer tab upgrade the schema
      if (settled) return db.close();
      settled = true;
      clearTimeout(timer);
      resolve(db);
    };
    req.onerror = () => {
      clearTimeout(timer);
      settled = true;
      reject(req.error ?? new Error("IndexedDB open failed"));
    };
    req.onblocked = () => warn("IndexedDB upgrade is blocked by another open tab");
  });
}

function idbBackend(db: IDBDatabase): Backend {
  function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = op(tx.objectStore(STORE));
      let result: T;
      req.onsuccess = () => (result = req.result);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    });
  }
  return {
    persistent: true,
    put: async (s) => void (await run("readwrite", (st) => st.put(s))),
    get: (id) => run("readonly", (st) => st.get(id)),
    getAll: () => run("readonly", (st) => st.getAll()),
    delete: async (id) => void (await run("readwrite", (st) => st.delete(id))),
  };
}

function structuredCloneJson<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

const cleanName = (name: string) => stripUnsafeChars(name).replace(/[\t\n\r]/g, " ").trim().slice(0, MAX_NAME);

/** Shape check of a stored RunRequest: JSON-safe, no prototype-polluting keys, bounded size and
 *  the fields the app dereferences before sim.validate runs. Full validation stays in sim.validate. */
function isStoredRequest(x: unknown): x is RunRequest {
  if (!isPlainObject(x)) return false;
  try {
    assertNoForbiddenKeys(x);
    if (JSON.stringify(x).length > MAX_REQUEST_CHARS) return false;
  } catch {
    return false;
  }
  const d = x.data;
  return (
    typeof x.template === "string" &&
    TEMPLATES.includes(x.template) &&
    typeof x.horizonYears === "number" &&
    Number.isFinite(x.horizonYears) &&
    Array.isArray(x.portfolios) &&
    x.portfolios.every(isPlainObject) &&
    Array.isArray(x.models) &&
    isPlainObject(d) &&
    typeof d.kind === "string" &&
    DATA_KINDS.includes(d.kind)
  );
}

function isSavedScenario(x: unknown): x is SavedScenario {
  if (!isPlainObject(x) || !hasOnlyKeys(x, RECORD_KEYS)) return false;
  return (
    typeof x.id === "string" &&
    ID_RE.test(x.id) &&
    typeof x.name === "string" &&
    x.name.length <= MAX_NAME * 2 &&
    typeof x.savedAt === "string" &&
    ISO_RE.test(x.savedAt) &&
    isStoredRequest(x.request) &&
    (x.lastFingerprint === undefined || (typeof x.lastFingerprint === "string" && FINGERPRINT_RE.test(x.lastFingerprint)))
  );
}

/** A fresh copy with a cleaned name (records are validated on every read, never trusted). */
function toSaved(x: SavedScenario): SavedScenario {
  const out: SavedScenario = {
    id: x.id,
    name: cleanName(x.name) || "Untitled scenario",
    savedAt: x.savedAt,
    request: structuredCloneJson(x.request),
  };
  if (x.lastFingerprint !== undefined) out.lastFingerprint = x.lastFingerprint;
  return out;
}

function newId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function createScenarioStore(options: ScenarioStoreOptions = {}): ScenarioStore {
  const source = "indexedDB" in options ? options.indexedDB : () => globalThis.indexedDB;
  const timeoutMs = options.openTimeoutMs ?? 3000;
  const warn = options.logger?.warn ?? ((...a: unknown[]) => console.warn(...a));
  const memory = memoryBackend();
  let backend: Promise<Backend> | undefined;

  function getBackend(): Promise<Backend> {
    if (!backend) {
      backend = (async () => {
        try {
          const factory = typeof source === "function" ? source() : source;
          if (!factory) throw new Error("IndexedDB is not available");
          return idbBackend(await openDatabase(factory, timeoutMs, warn));
        } catch (e) {
          warn("Saved scenarios will be kept in memory for this session only:", e);
          return memory;
        }
      })();
    }
    return backend;
  }

  async function call<T>(op: (b: Backend) => Promise<T>): Promise<T> {
    const b = await getBackend();
    try {
      return await op(b);
    } catch (e) {
      if (b === memory) throw e;
      warn("IndexedDB failed; saved scenarios are now kept in memory for this session:", e);
      backend = Promise.resolve(memory);
      return op(memory);
    }
  }

  return {
    async available() {
      return (await getBackend()).persistent;
    },

    async save(name: string, request: RunRequest, lastFingerprint?: string) {
      const trimmed = cleanName(String(name ?? ""));
      let copy: RunRequest;
      try {
        assertNoForbiddenKeys(request);
        copy = structuredCloneJson(request);
      } catch (e) {
        throw new Error(`This scenario cannot be saved: ${(e as Error).message}.`);
      }
      if (!isStoredRequest(copy)) throw new Error("This scenario cannot be saved: the plan is incomplete or too large.");
      const scenario: SavedScenario = {
        id: newId(),
        name: trimmed || "Untitled scenario",
        savedAt: new Date().toISOString(),
        request: copy,
      };
      if (lastFingerprint !== undefined) scenario.lastFingerprint = lastFingerprint;
      await call((b) => b.put(scenario));
      return structuredCloneJson(scenario);
    },

    async list() {
      const rows = await call((b) => b.getAll());
      return rows
        .filter(isSavedScenario)
        .map(toSaved)
        .sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : a.name.localeCompare(b.name)));
    },

    async get(id: string) {
      if (typeof id !== "string" || !ID_RE.test(id)) return undefined;
      const row = await call((b) => b.get(id));
      return isSavedScenario(row) ? toSaved(row) : undefined;
    },

    async remove(id: string) {
      await call((b) => b.delete(id));
    },
  };
}

export const scenarioStore: ScenarioStore = createScenarioStore();
