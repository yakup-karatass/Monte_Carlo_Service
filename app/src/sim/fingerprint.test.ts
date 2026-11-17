// @vitest-environment node
import { describe, expect, it } from "vitest";
import { canonicalJson, runFingerprint } from "./fingerprint";
import { validRequest } from "./fixtures.testutil";

describe("canonicalJson", () => {
  it("sorts keys recursively and drops undefined", () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: undefined }], e: null })).toBe('{"a":[{"d":2}],"b":1,"e":null}');
  });
});

describe("runFingerprint (ADR-011)", () => {
  const base = { request: validRequest(), seed: "42", engineVersion: "0.1.0" };

  it("is a SHA-256 hex digest, stable for the same inputs", async () => {
    const a = await runFingerprint(base);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await runFingerprint({ ...base, request: validRequest() })).toBe(a);
  });

  it("ignores key order of the request", async () => {
    const r = validRequest();
    const reordered = Object.fromEntries(Object.entries(r).reverse()) as typeof r;
    expect(await runFingerprint({ ...base, request: reordered })).toBe(await runFingerprint(base));
  });

  it("changes with the seed, engine version, data and path count", async () => {
    const a = await runFingerprint(base);
    expect(await runFingerprint({ ...base, seed: "43" })).not.toBe(a);
    expect(await runFingerprint({ ...base, engineVersion: "0.1.1" })).not.toBe(a);
    expect(await runFingerprint({ ...base, request: validRequest({ pathCount: 50_000 }) })).not.toBe(a);
    expect(await runFingerprint({ ...base, request: validRequest({ data: { kind: "snapshot", snapshotId: "x" } }) })).not.toBe(a);
  });

  it("uses the chosen seed, not the request's optional seed field", async () => {
    expect(await runFingerprint({ ...base, request: validRequest({ seed: "42" }) })).toBe(await runFingerprint(base));
  });
});
