// npm audit gate with a narrow, expiring allowlist (SEC-14, LAUNCH_PLAN.md R2).
//   node scripts/audit-check.mjs            (from the repo root; runs npm audit in app/)
// Rules:
//   1. Production dependencies (`npm audit --omit=dev`): any high/critical advisory fails. No exceptions.
//   2. All dependencies: every high/critical advisory must match an allowlist entry by exact GHSA id
//      AND package, and the entry must not be expired.
//   3. Allowlist entries are validated (GHSA id format, no wildcards, a reason, expiry <= 90 days after added).
//   4. Fail closed: an npm error, missing output or unexpected JSON fails the gate.
// Unused allowlist entries only warn, so a fixed upstream release is noticed and the entry removed.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const BLOCKING = new Set(["high", "critical"]);
const GHSA = /^GHSA-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}-[23456789cfghjmpqrvwx]{4}$/;
const MAX_DAYS = 90;
const DAY_MS = 86_400_000;

/** Parse an `npm audit --json` report; throws on anything that is not a v2 report. */
export function parseReport(text, label) {
  let report;
  try {
    report = JSON.parse(text);
  } catch {
    throw new Error(`${label}: npm audit did not return JSON`);
  }
  if (report?.error) throw new Error(`${label}: npm audit failed: ${report.error.summary ?? report.error.code ?? "unknown error"}`);
  if (report?.auditReportVersion !== 2 || typeof report.vulnerabilities !== "object" || report.vulnerabilities === null) {
    throw new Error(`${label}: unexpected npm audit report format`);
  }
  return report;
}

/** Blocking advisories (objects in `via`), one per (GHSA id, package). Transitive string entries are covered by their root. */
export function blockingAdvisories(report) {
  const found = new Map();
  for (const vuln of Object.values(report.vulnerabilities)) {
    for (const via of vuln.via ?? []) {
      if (typeof via !== "object" || via === null || !BLOCKING.has(via.severity)) continue;
      const id = String(via.url ?? "").match(/GHSA-[\w-]+$/)?.[0] ?? `npm-${via.source}`;
      const pkg = String(via.name ?? via.dependency ?? "");
      found.set(`${id} ${pkg}`, { id, package: pkg, severity: via.severity, title: String(via.title ?? "") });
    }
  }
  return [...found.values()];
}

const parseDate = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s ?? "") ? Date.parse(`${s}T00:00:00Z`) : NaN);

/** Validate the allowlist file; returns the problems (empty when valid). */
export function validateAllowlist(list) {
  const problems = [];
  if (!Array.isArray(list?.entries)) return ["allowlist: `entries` must be an array"];
  list.entries.forEach((e, i) => {
    const where = `allowlist entry ${i + 1}`;
    if (!GHSA.test(e?.id ?? "")) problems.push(`${where}: id must be an exact GHSA id`);
    if (typeof e?.package !== "string" || !/^(@[\w.-]+\/)?[\w.-]+$/.test(e.package)) problems.push(`${where}: package must be one exact package name`);
    if (typeof e?.reason !== "string" || e.reason.trim().length < 20) problems.push(`${where}: reason must explain the exception`);
    const added = parseDate(e?.added);
    const expires = parseDate(e?.expires);
    if (Number.isNaN(added) || Number.isNaN(expires)) problems.push(`${where}: added/expires must be YYYY-MM-DD`);
    else if (expires < added || (expires - added) / DAY_MS > MAX_DAYS) problems.push(`${where}: expires must be within ${MAX_DAYS} days of added`);
  });
  return problems;
}

/** Decide the gate. `today` is a YYYY-MM-DD string. */
export function evaluate({ all, prod, allowlist, today }) {
  const errors = [];
  const warnings = [];
  const notes = [];
  errors.push(...validateAllowlist(allowlist));
  const now = parseDate(today);
  for (const a of blockingAdvisories(prod)) {
    errors.push(`production dependency advisory (no exceptions): ${a.id} ${a.package} [${a.severity}] ${a.title}`);
  }
  const entries = Array.isArray(allowlist?.entries) ? allowlist.entries : [];
  const used = new Set();
  for (const a of blockingAdvisories(all)) {
    const entry = entries.find((e) => e.id === a.id && e.package === a.package);
    if (!entry) {
      errors.push(`new ${a.severity} advisory: ${a.id} ${a.package} ${a.title}`);
      continue;
    }
    used.add(entry);
    const expires = parseDate(entry.expires);
    if (!(now <= expires)) errors.push(`allowlist entry for ${a.id} ${a.package} expired on ${entry.expires}`);
    else notes.push(`allowed (dev tooling): ${a.id} ${a.package}, expires ${entry.expires} (${Math.round((expires - now) / DAY_MS)} days)`);
  }
  for (const e of entries) if (!used.has(e)) warnings.push(`stale allowlist entry ${e.id} ${e.package}: no longer reported, remove it`);
  return { ok: errors.length === 0, errors, warnings, notes };
}

function runAudit(appDir, extra) {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const r = spawnSync(npm, ["audit", "--json", ...extra], { cwd: appDir, encoding: "utf8", shell: process.platform === "win32" });
  if (r.error) throw new Error(`could not run npm audit: ${r.error.message}`);
  if (!r.stdout?.trim()) throw new Error(`npm audit produced no output (exit ${r.status}): ${r.stderr?.trim() ?? ""}`);
  return r.stdout;
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const app = join(root, "app");
  try {
    const allowlist = JSON.parse(readFileSync(join(root, "security", "audit-allowlist.json"), "utf8"));
    const all = parseReport(runAudit(app, []), "all dependencies");
    const prod = parseReport(runAudit(app, ["--omit=dev"]), "production dependencies");
    const today = new Date().toISOString().slice(0, 10);
    const result = evaluate({ all, prod, allowlist, today });
    result.notes.forEach((n) => console.log(`note: ${n}`));
    result.warnings.forEach((w) => console.warn(`warning: ${w}`));
    result.errors.forEach((e) => console.error(`FAIL: ${e}`));
    console.log(result.ok ? "audit gate: PASS" : "audit gate: FAIL");
    return result.ok ? 0 : 1;
  } catch (error) {
    console.error(`FAIL: ${error.message}`);
    console.log("audit gate: FAIL (could not run)");
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exit(main());
