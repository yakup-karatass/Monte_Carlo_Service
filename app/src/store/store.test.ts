// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { RunRequest } from "../contracts/types";
import { createScenarioStore, DB_NAME, DB_VERSION } from "./index";
import { createFakeIndexedDB } from "./fakeIndexedDB.testutil";

const request = (horizonYears = 20): RunRequest => ({
  template: "goal",
  currency: "EUR",
  horizonYears,
  initialAmount: 10_000,
  monthlyContribution: 300,
  goalAmount: 150_000,
  inflationAdjusted: true,
  annualFee: 0.002,
  rebalancing: "yearly",
  portfolios: [{ id: "p1", label: "60/40", weights: { us_equity: 0.6, us_treasury_10y: 0.4 } }],
  models: ["lognormal", "bootstrap"],
  pathCount: 100_000,
  seed: "12345",
  data: { kind: "snapshot", snapshotId: "2026-11-17-abcdef" },
});

const quiet = { warn: () => {} };

function behavesLikeAStore(make: () => ReturnType<typeof createScenarioStore>) {
  it("saves, lists newest first, gets and removes", async () => {
    const store = make();
    const a = await store.save("First", request(10));
    await new Promise((r) => setTimeout(r, 5));
    const b = await store.save("Second", request(30), "f".repeat(64));
    expect(a.id).not.toBe(b.id);
    expect(b.lastFingerprint).toBe("f".repeat(64));
    expect((await store.list()).map((s) => s.name)).toEqual(["Second", "First"]);
    expect((await store.get(a.id))?.request.horizonYears).toBe(10);
    await store.remove(a.id);
    expect(await store.get(a.id)).toBeUndefined();
    expect(await store.list()).toHaveLength(1);
  });

  it("stores a copy, not the caller's object", async () => {
    const store = make();
    const req = request();
    const saved = await store.save("Copy", req);
    req.horizonYears = 99;
    expect((await store.get(saved.id))?.request.horizonYears).toBe(20);
  });

  it("names empty scenarios instead of failing", async () => {
    const saved = await make().save("   ", request());
    expect(saved.name).toBe("Untitled scenario");
  });

  it("removing an unknown id is a no-op", async () => {
    await expect(make().remove("nope")).resolves.toBeUndefined();
  });
}

describe("ScenarioStore with IndexedDB", () => {
  behavesLikeAStore(() => createScenarioStore({ indexedDB: createFakeIndexedDB() as unknown as IDBFactory, logger: quiet }));

  it("reports available and persists across store instances", async () => {
    const idb = createFakeIndexedDB() as unknown as IDBFactory;
    const one = createScenarioStore({ indexedDB: idb, logger: quiet });
    expect(await one.available()).toBe(true);
    const saved = await one.save("Persisted", request());
    const two = createScenarioStore({ indexedDB: idb, logger: quiet });
    expect((await two.get(saved.id))?.name).toBe("Persisted");
  });

  it("creates the versioned schema on first open", async () => {
    const idb = createFakeIndexedDB();
    await createScenarioStore({ indexedDB: idb as unknown as IDBFactory, logger: quiet }).list();
    expect(idb.upgrades).toEqual([{ oldVersion: 0, newVersion: DB_VERSION }]);
    const db = idb.databases.get(DB_NAME)!;
    expect(db.objectStoreNames.contains("scenarios")).toBe(true);
  });

  it("skips corrupt records instead of failing", async () => {
    const idb = createFakeIndexedDB();
    const store = createScenarioStore({ indexedDB: idb as unknown as IDBFactory, logger: quiet });
    await store.save("Good", request());
    idb.databases.get(DB_NAME)!.stores.get("scenarios")!.rows.set("bad", { id: "bad", name: 3 });
    expect((await store.list()).map((s) => s.name)).toEqual(["Good"]);
    expect(await store.get("bad")).toBeUndefined();
  });

  it("falls back to memory when an operation fails mid-session", async () => {
    const idb = createFakeIndexedDB();
    const store = createScenarioStore({ indexedDB: idb as unknown as IDBFactory, logger: quiet });
    expect(await store.available()).toBe(true);
    idb.databases.get(DB_NAME)!.failOps = true;
    const saved = await store.save("After failure", request());
    expect(await store.available()).toBe(false);
    expect((await store.get(saved.id))?.name).toBe("After failure");
  });
});

describe("ScenarioStore without IndexedDB (private windows)", () => {
  const cases: Array<[string, () => IDBFactory | undefined]> = [
    ["indexedDB is undefined", () => undefined],
    ["open() throws", () => createFakeIndexedDB("open-throws") as unknown as IDBFactory],
    ["open() fires an error", () => createFakeIndexedDB("open-error") as unknown as IDBFactory],
    ["open() never completes", () => createFakeIndexedDB("never-opens") as unknown as IDBFactory],
  ];
  for (const [name, idb] of cases) {
    describe(name, () => {
      behavesLikeAStore(() => createScenarioStore({ indexedDB: idb(), openTimeoutMs: 50, logger: quiet }));

      it("reports unavailable and never throws", async () => {
        const store = createScenarioStore({ indexedDB: idb(), openTimeoutMs: 50, logger: quiet });
        expect(await store.available()).toBe(false);
        await expect(store.list()).resolves.toEqual([]);
      });
    });
  }

  it("a throwing indexedDB getter is handled", async () => {
    const store = createScenarioStore({
      indexedDB: () => {
        throw new Error("SecurityError");
      },
      logger: quiet,
    });
    expect(await store.available()).toBe(false);
    expect((await store.save("x", request())).name).toBe("x");
  });
});

describe("ScenarioStore validates records read from IndexedDB (tampered or old data)", () => {
  async function storeWith(rows: Record<string, unknown>) {
    const idb = createFakeIndexedDB();
    const store = createScenarioStore({ indexedDB: idb as unknown as IDBFactory, logger: quiet });
    const good = await store.save("Good", request());
    const table = idb.databases.get(DB_NAME)!.stores.get("scenarios")!.rows;
    for (const [id, row] of Object.entries(rows)) table.set(id, row);
    return { store, good };
  }
  const valid = (over: Record<string, unknown> = {}) => ({
    id: "0123456789abcdef0123456789abcdef",
    name: "Row",
    savedAt: "2026-11-17T10:00:00.000Z",
    request: request(),
    ...over,
  });

  const hostile: Array<[string, Record<string, unknown>]> = [
    ["a __proto__ key in the request", valid({ request: JSON.parse('{"__proto__":{"polluted":true},"template":"goal"}') })],
    ["a nested constructor key", valid({ request: { ...request(), portfolios: [JSON.parse('{"constructor":{"prototype":{}}}')] } })],
    ["an unknown template", valid({ request: { ...request(), template: "<script>" } })],
    ["an unknown data source kind", valid({ request: { ...request(), data: { kind: "url", href: "javascript:alert(1)" } } })],
    ["portfolios that are not a list", valid({ request: { ...request(), portfolios: "x" } })],
    ["a non-finite horizon", valid({ request: { ...request(), horizonYears: "20" } })],
    ["an id with unexpected characters", valid({ id: "../../x" })],
    ["a savedAt that is not an ISO date", valid({ savedAt: "<img>" })],
    ["a malformed fingerprint", valid({ lastFingerprint: "abc" })],
    ["an oversized request", valid({ request: { ...request(), currency: "x".repeat(300_000) } })],
    ["unknown fields on the record", valid({ html: "<b>" })],
  ];
  for (const [why, row] of hostile) {
    it(`skips a record with ${why}`, async () => {
      const { store, good } = await storeWith({ [String(row.id)]: row });
      expect((await store.list()).map((s) => s.id)).toEqual([good.id]);
      expect(await store.get(String(row.id))).toBeUndefined();
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });
  }

  it("accepts a valid record and strips control and bidi characters from its name", async () => {
    const row = valid({ name: "Retire‮ 2050\u0007" });
    const { store } = await storeWith({ [row.id]: row });
    expect((await store.get(row.id))?.name).toBe("Retire 2050");
  });

  it("save strips unsafe characters from the name and refuses a request with forbidden keys", async () => {
    const store = createScenarioStore({ indexedDB: undefined, logger: quiet });
    expect((await store.save("My‮plan\u0000", request())).name).toBe("Myplan");
    const bad = { ...request(), extra: JSON.parse('{"__proto__":{"x":1}}') } as unknown as RunRequest;
    await expect(store.save("x", bad)).rejects.toThrow(/cannot be saved/);
  });

  it("get with a non-string or malformed id returns undefined without touching storage", async () => {
    const { store } = await storeWith({});
    expect(await store.get("")).toBeUndefined();
    expect(await store.get(undefined as unknown as string)).toBeUndefined();
  });
});
