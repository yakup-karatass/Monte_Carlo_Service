// Test-only: a minimal in-memory imitation of the IndexedDB request/event API, covering just
// what store/index.ts uses (open + upgrade, one object store, put/get/getAll/delete).
// Not a full implementation; swap for the `fake-indexeddb` package if more fidelity is needed.

type Handler = ((ev: unknown) => void) | null;

class FakeRequest<T = unknown> {
  result: T | undefined;
  error: Error | null = null;
  onsuccess: Handler = null;
  onerror: Handler = null;
  onupgradeneeded: Handler = null;
  onblocked: Handler = null;
  transaction: FakeTransaction | null = null;
  succeed(value: T) {
    this.result = value;
    this.onsuccess?.({ target: this });
  }
  fail(err: Error) {
    this.error = err;
    this.onerror?.({ target: this });
  }
}

class FakeStore {
  rows = new Map<string, unknown>();
  indexes = new Set<string>();
  constructor(readonly keyPath: string) {}
}

class FakeObjectStoreHandle {
  constructor(
    private readonly store: FakeStore,
    private readonly tx: FakeTransaction,
  ) {}
  createIndex(name: string) {
    this.store.indexes.add(name);
  }
  private req<T>(fn: () => T): FakeRequest<T> {
    const r = new FakeRequest<T>();
    this.tx.pending++;
    setTimeout(() => {
      if (this.tx.db.failOps) r.fail(new Error("simulated failure"));
      else r.succeed(structuredClone(fn()));
      this.tx.done();
    }, 0);
    return r;
  }
  put(value: Record<string, unknown>) {
    return this.req(() => {
      const key = String(value[this.store.keyPath]);
      if (this.tx.mode !== "readwrite") throw new Error("read-only transaction");
      this.store.rows.set(key, structuredClone(value));
      return key;
    });
  }
  get(key: string) {
    return this.req(() => this.store.rows.get(key));
  }
  getAll() {
    return this.req(() => [...this.store.rows.values()]);
  }
  delete(key: string) {
    return this.req(() => {
      this.store.rows.delete(key);
      return undefined;
    });
  }
}

class FakeTransaction {
  oncomplete: Handler = null;
  onerror: Handler = null;
  onabort: Handler = null;
  error: Error | null = null;
  pending = 0;
  constructor(
    readonly db: FakeDatabase,
    readonly mode: string,
  ) {}
  objectStore(name: string) {
    const s = this.db.stores.get(name);
    if (!s) throw new Error(`no store ${name}`);
    return new FakeObjectStoreHandle(s, this);
  }
  done() {
    if (--this.pending === 0) setTimeout(() => this.oncomplete?.({}), 0);
  }
}

class FakeDatabase {
  stores = new Map<string, FakeStore>();
  version = 0;
  failOps = false;
  onversionchange: Handler = null;
  get objectStoreNames() {
    return { contains: (n: string) => this.stores.has(n) };
  }
  createObjectStore(name: string, opts: { keyPath: string }) {
    const s = new FakeStore(opts.keyPath);
    this.stores.set(name, s);
    return new FakeObjectStoreHandle(s, new FakeTransaction(this, "versionchange"));
  }
  transaction(_names: string | string[], mode = "readonly") {
    return new FakeTransaction(this, mode);
  }
  close() {}
}

export interface FakeIDBFactory {
  open(name: string, version?: number): unknown;
  /** Test controls. */
  databases: Map<string, FakeDatabase>;
  upgrades: Array<{ oldVersion: number; newVersion: number }>;
}

export function createFakeIndexedDB(mode: "ok" | "open-error" | "open-throws" | "never-opens" = "ok"): FakeIDBFactory {
  const databases = new Map<string, FakeDatabase>();
  const upgrades: Array<{ oldVersion: number; newVersion: number }> = [];
  return {
    databases,
    upgrades,
    open(name: string, version = 1) {
      if (mode === "open-throws") throw new Error("SecurityError: storage disabled");
      const req = new FakeRequest<FakeDatabase>();
      setTimeout(() => {
        if (mode === "never-opens") return;
        if (mode === "open-error") return req.fail(new Error("InvalidStateError"));
        let db = databases.get(name);
        if (!db) databases.set(name, (db = new FakeDatabase()));
        if (db.version < version) {
          const oldVersion = db.version;
          db.version = version;
          upgrades.push({ oldVersion, newVersion: version });
          req.result = db;
          req.transaction = new FakeTransaction(db, "versionchange");
          req.onupgradeneeded?.({ target: req, oldVersion, newVersion: version });
        }
        req.succeed(db);
      }, 0);
      return req;
    },
  };
}
