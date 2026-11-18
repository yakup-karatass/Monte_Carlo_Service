// node --test scripts/audit-check.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate, parseReport, validateAllowlist } from "./audit-check.mjs";

const advisory = (id, name, severity = "high") => ({
  source: 1, name, dependency: name, title: `${name} issue`, url: `https://github.com/advisories/${id}`, severity,
});
const report = (vulns) => ({ auditReportVersion: 2, vulnerabilities: vulns, metadata: {} });
const PICO = "GHSA-fc5q-39xc-vjpf";
// Shape recorded from `npm audit --json` on 2026-11-18: one root advisory object, the rest transitive strings.
const recorded = report({
  picomatch: { severity: "high", via: [advisory(PICO, "picomatch")] },
  vite: { severity: "high", via: ["picomatch", "tinyglobby"] },
  vitest: { severity: "high", via: ["picomatch", "tinyglobby", "vite"] },
});
const clean = report({});
const entry = { id: PICO, package: "picomatch", reason: "dev-only build tooling, no fixed release yet", added: "2026-11-18", expires: "2027-02-16" };
const allowlist = { entries: [entry] };

test("allowlisted dev-only advisory passes and is reported with its expiry", () => {
  const r = evaluate({ all: recorded, prod: clean, allowlist, today: "2026-11-18" });
  assert.equal(r.ok, true);
  assert.deepEqual(r.errors, []);
  assert.match(r.notes[0], /GHSA-fc5q-39xc-vjpf picomatch, expires 2027-02-16 \(90 days\)/);
});

test("a new high advisory fails", () => {
  const all = report({ ...recorded.vulnerabilities, lodash: { severity: "high", via: [advisory("GHSA-29mw-wpgm-hmr9", "lodash")] } });
  const r = evaluate({ all, prod: clean, allowlist, today: "2026-11-18" });
  assert.equal(r.ok, false);
  assert.match(r.errors.join("\n"), /new high advisory: GHSA-29mw-wpgm-hmr9 lodash/);
});

test("a new critical advisory fails", () => {
  const all = report({ x: { severity: "critical", via: [advisory("GHSA-29mw-wpgm-hmr9", "x", "critical")] } });
  assert.equal(evaluate({ all, prod: clean, allowlist, today: "2026-11-18" }).ok, false);
});

test("the same advisory id on a different package is not covered", () => {
  const all = report({ other: { severity: "high", via: [advisory(PICO, "other")] } });
  assert.equal(evaluate({ all, prod: clean, allowlist, today: "2026-11-18" }).ok, false);
});

test("an expired entry fails", () => {
  const r = evaluate({ all: recorded, prod: clean, allowlist, today: "2027-02-17" });
  assert.equal(r.ok, false);
  assert.match(r.errors.join("\n"), /expired on 2027-02-16/);
});

test("the expiry day itself still passes", () => {
  assert.equal(evaluate({ all: recorded, prod: clean, allowlist, today: "2027-02-16" }).ok, true);
});

test("a production dependency advisory fails even when allowlisted", () => {
  const r = evaluate({ all: recorded, prod: recorded, allowlist, today: "2026-11-18" });
  assert.equal(r.ok, false);
  assert.match(r.errors.join("\n"), /production dependency advisory \(no exceptions\)/);
});

test("low and moderate advisories are ignored, like --audit-level=high", () => {
  const all = report({ a: { severity: "moderate", via: [advisory("GHSA-29mw-wpgm-hmr9", "a", "moderate")] }, b: { severity: "low", via: [advisory("GHSA-29mw-wpgm-hmr8", "b", "low")] } });
  assert.equal(evaluate({ all, prod: clean, allowlist: { entries: [] }, today: "2026-11-18" }).ok, true);
});

test("an unused entry warns but does not fail", () => {
  const r = evaluate({ all: clean, prod: clean, allowlist, today: "2026-11-18" });
  assert.equal(r.ok, true);
  assert.match(r.warnings[0], /stale allowlist entry/);
});

test("allowlist entries must be exact, explained and short-lived", () => {
  assert.deepEqual(validateAllowlist(allowlist), []);
  assert.match(validateAllowlist({ entries: [{ ...entry, id: "GHSA-*" }] }).join(), /exact GHSA id/);
  assert.match(validateAllowlist({ entries: [{ ...entry, package: "*" }] }).join(), /one exact package/);
  assert.match(validateAllowlist({ entries: [{ ...entry, reason: "ok" }] }).join(), /reason/);
  assert.match(validateAllowlist({ entries: [{ ...entry, expires: "2027-02-17" }] }).join(), /within 90 days/);
  assert.match(validateAllowlist({ entries: [{ ...entry, expires: "2026-11-17" }] }).join(), /within 90 days/);
  assert.match(validateAllowlist({ entries: [{ ...entry, expires: "soon" }] }).join(), /YYYY-MM-DD/);
  assert.match(validateAllowlist({}).join(), /must be an array/);
  // An invalid allowlist fails the gate even when it would match.
  assert.equal(evaluate({ all: recorded, prod: clean, allowlist: { entries: [{ ...entry, expires: "2028-01-01" }] }, today: "2026-11-18" }).ok, false);
});

test("fail closed on non-JSON, npm errors and unknown formats", () => {
  assert.throws(() => parseReport("npm ERR! network", "all"), /did not return JSON/);
  assert.throws(() => parseReport(JSON.stringify({ error: { code: "ENOTFOUND", summary: "registry unreachable" } }), "all"), /registry unreachable/);
  assert.throws(() => parseReport(JSON.stringify({ auditReportVersion: 1, advisories: {} }), "all"), /unexpected npm audit report format/);
  assert.equal(parseReport(JSON.stringify(recorded), "all").auditReportVersion, 2);
});
