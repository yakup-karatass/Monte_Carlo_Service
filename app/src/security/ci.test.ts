// @vitest-environment node
// Security review §3: the GitHub Actions workflow stays hardened (checked statically, so a change
// that loosens it fails here before it ever runs on GitHub).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const ci = readFileSync(root(".github/workflows/ci.yml"), "utf8");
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
    expect(code).toMatch(/npm audit --audit-level=high/);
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
        .split("\n")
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
