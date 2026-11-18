// @vitest-environment node
// Security review (docs/SECURITY_REVIEW.md): a static scan of shipped source for dangerous sinks.
// Any new hit fails the suite; a deliberate exception must be added to ALLOW with a reason.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const srcRoot = fileURLToPath(new URL("..", import.meta.url));
const appRoot = fileURLToPath(new URL("../..", import.meta.url));

/** Shipped source: .ts/.tsx under src/ excluding tests, test utilities, generated glue and mocks of tests. */
function shippedFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === "engine-pkg" || name === "node_modules" || name === "__tests__" || name === "test") continue;
      out.push(...shippedFiles(p));
    } else if (/\.(ts|tsx)$/.test(name) && !/\.(test|testutil)\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts")) {
      out.push(p);
    }
  }
  return out;
}

const files = shippedFiles(srcRoot).map((p) => ({ path: relative(appRoot, p).split(sep).join("/"), text: readFileSync(p, "utf8") }));

const RULES: Array<{ id: string; re: RegExp; why: string }> = [
  { id: "dangerouslySetInnerHTML", re: /dangerouslySetInnerHTML/, why: "HTML injection sink" },
  { id: "innerHTML", re: /\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML\s*\(/, why: "HTML injection sink" },
  { id: "document.write", re: /document\.(write|writeln)\s*\(/, why: "HTML injection sink" },
  { id: "eval", re: /(^|[^.\w])eval\s*\(/, why: "code execution sink" },
  { id: "new Function", re: /new\s+Function\s*\(/, why: "code execution sink" },
  { id: "string timer", re: /set(Timeout|Interval)\s*\(\s*["'`]/, why: "string-evaluating timer" },
  { id: "javascript: URL", re: /["'`]\s*javascript:/i, why: "script URL" },
  { id: "postMessage *", re: /postMessage\([^)]*,\s*["']\*["']/, why: "wildcard target origin" },
  { id: "createContextualFragment", re: /createContextualFragment\s*\(/, why: "HTML injection sink" },
  { id: "srcdoc", re: /\bsrcDoc\s*=|\bsrcdoc\s*=/, why: "HTML injection sink" },
  { id: "importScripts", re: /importScripts\s*\(/, why: "dynamic script loading" },
  { id: "dynamic import of a variable", re: /import\(\s*[a-zA-Z_$][\w$.]*\s*\)/, why: "dynamic code loading" },
];

/** Deliberate exceptions: "file:rule" → reason. Keep this empty unless reviewed. */
const ALLOW: Record<string, string> = {};

describe("static scan of shipped source", () => {
  it("finds the source files", () => {
    expect(files.length).toBeGreaterThan(30);
    expect(files.some((f) => f.path === "src/ui/App.tsx")).toBe(true);
  });

  for (const rule of RULES) {
    it(`has no ${rule.id} (${rule.why})`, () => {
      const hits = files
        .filter((f) => !ALLOW[`${f.path}:${rule.id}`])
        .flatMap((f) =>
          f.text.split("\n").flatMap((line, i) => (rule.re.test(line) && !/^\s*(\/\/|\*)/.test(line) ? [`${f.path}:${i + 1}`] : [])),
        );
      expect(hits).toEqual([]);
    });
  }

  it("renders every <a href> from the router's href() helper or a fragment literal (no data-supplied URLs)", () => {
    const bad = files.flatMap((f) =>
      [...f.text.matchAll(/\bhref=(\{[^}]*\}|"[^"]*"|'[^']*')/g)]
        // href(route) only ever returns "#/<route>" for a typed Route, so its argument is safe.
        .filter(([, v]) => !/^\{href\([\w."]+\)\}$/.test(v!) && !/^"#[\w-]*"$/.test(v!))
        .map(([m]) => `${f.path}: ${m}`),
    );
    expect(bad).toEqual([]);
  });

  it('opens no link in a new window without rel="noopener"', () => {
    const bad = files.flatMap((f) =>
      [...f.text.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)].filter(([tag]) => !/rel="[^"]*noopener/.test(tag)).map(([t]) => `${f.path}: ${t}`),
    );
    expect(bad).toEqual([]);
  });

  it("parses fetched or stored JSON only in modules that also reject prototype-polluting keys", () => {
    const parsers = files.filter((f) => /JSON\.parse\(|\.json\(\)/.test(f.text));
    const unguarded = parsers
      .filter((f) => !/assertNoForbiddenKeys|safeJsonParse/.test(f.text))
      .map((f) => f.path)
      // Reviewed: worker parses engine-produced info_json (trusted wasm output); the validation report
      // reader copies only allowlisted fields into fresh objects, so a __proto__ key is inert.
      .filter((p) => !["src/workers/workerCore.ts", "src/ui/pages/Validation.tsx"].includes(p));
    expect(unguarded).toEqual([]);
  });
});
