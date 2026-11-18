// @vitest-environment node
// Security review §3: the GitHub Actions workflow stays hardened (checked statically, so a change
// that loosens it fails here before it ever runs on GitHub).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
// Normalise line endings: a Windows checkout (core.autocrlf) must not change what is asserted.
const ci = readFileSync(root(".github/workflows/ci.yml"), "utf8").replace(/\r\n/g, "\n");
const steps = ci.split("\n").filter((l) => !l.trim().startsWith("#"));
const code = steps.join("\n");

describe("CI workflow hardening", () => {
  it("has a read-only token at the top level", () => {
    expect(code).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(code).not.toMatch(/:\s*write\b/);
  });

  it("pins every action by full commit SHA with a version comment", () => {
    const uses = [...code.matchAll(/uses:\s*(\S+)(.*)$/gm)];
    expect(uses.length).toBeGreaterThan(0);
    for (const [, ref, rest] of uses) {
      expect(ref, ref).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
      expect(rest, ref).toMatch(/# v\d+\.\d+\.\d+/);
    }
  });

  it("never uses pull_request_target / workflow_run or interpolates event data into scripts", () => {
    expect(code).not.toMatch(/pull_request_target|workflow_run/);
    expect(code).not.toMatch(/\$\{\{\s*github\.event\./);
  });

  it("does not persist git credentials and installs npm packages without scripts", () => {
    expect(code).toMatch(/persist-credentials: false/);
    expect(code).toMatch(/npm ci --ignore-scripts/);
    expect(code).not.toMatch(/npm install\b/);
  });

  it("runs the blocking audits and the security suites", () => {
    // SEC-14: the npm audit runs through the allowlist gate (high/critical block, no prod exceptions).
    expect(code).toMatch(/node scripts\/audit-check\.mjs/);
    expect(code).toMatch(/node --test scripts\/audit-check\.test\.mjs/);
    expect(code).not.toMatch(/npm audit --audit-level=(low|moderate|critical)|npm audit \|\| true/);
    expect(code).toMatch(/npm audit signatures/);
    expect(code).toMatch(/cargo audit\b/);
    expect(code).toMatch(/vitest run src\/security/);
    expect(code).toMatch(/security\/test_pipeline_security\.py/);
    expect(code).toMatch(/wasm-hashes\.mjs check/);
    expect(code).not.toMatch(/continue-on-error:\s*true/);
  });
});

describe("archived engine binaries (SEC-11)", () => {
  it("every app/public/engine/*.wasm matches app/public/engine/SHA256SUMS", async () => {
    const { createHash } = await import("node:crypto");
    const { readdirSync } = await import("node:fs");
    const dir = root("app/public/engine");
    const sums = new Map(
      readFileSync(`${dir}/SHA256SUMS`, "utf8")
        .trim()
        .split(/\r?\n/)
        .map((l) => l.split(/ {2}/).reverse() as [string, string]),
    );
    const wasm = readdirSync(dir).filter((f) => f.endsWith(".wasm"));
    expect(wasm.length).toBeGreaterThan(0);
    for (const f of wasm) {
      expect(sums.get(f), f).toBe(createHash("sha256").update(readFileSync(`${dir}/${f}`)).digest("hex"));
    }
    expect([...sums.keys()].sort()).toEqual(wasm.sort());
  });
});

describe("npm audit allowlist (SEC-14)", () => {
  it("is valid, narrow and never covers more than one exact advisory per entry", async () => {
    // @ts-expect-error plain ESM script without type declarations
    const { validateAllowlist } = await import("../../../scripts/audit-check.mjs");
    const list = JSON.parse(readFileSync(root("security/audit-allowlist.json"), "utf8"));
    expect(validateAllowlist(list)).toEqual([]);
    expect(list.entries.length).toBeLessThanOrEqual(3);
  });
});
