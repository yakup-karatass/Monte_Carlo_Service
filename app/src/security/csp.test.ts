// @vitest-environment node
// Security review (docs/SECURITY_REVIEW.md): the Content Security Policy injected at build time.
// Checks the policy the build plugin emits (no build needed) and, when app/dist exists, the
// built index.html itself. SEC-01/02/03/05 are fixed; their tests are regression tests now.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import viteConfig, { CSP, SECURITY_HEADERS, headersFile } from "../../vite.config";
import { allowScriptUrl } from "../ui/lib/trustedTypes";

const appFile = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const sourceHtml = readFileSync(appFile("index.html"), "utf8");
const distHtmlPath = appFile("dist/index.html");

type Handler = (html: string, ctx: { server?: unknown }) => string;

function cspHandler(): Handler {
  const plugins = (viteConfig as { plugins?: unknown[] }).plugins ?? [];
  const flat = (plugins as unknown[]).flat(3) as Array<{ name?: string; transformIndexHtml?: { handler: Handler } }>;
  const plugin = flat.find((p) => p && p.name === "risklens-csp");
  if (!plugin?.transformIndexHtml) throw new Error("risklens-csp plugin not found in vite.config.ts");
  return plugin.transformIndexHtml.handler;
}

/** The CSP of the first <meta http-equiv="Content-Security-Policy"> in `html`, as directive → sources. */
function parseCsp(html: string): Map<string, string[]> | undefined {
  const m = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/i.exec(html);
  if (!m) return undefined;
  const out = new Map<string, string[]>();
  for (const part of m[1]!.split(";")) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) out.set(name.toLowerCase(), values);
  }
  return out;
}

function assertStrict(csp: Map<string, string[]>): void {
  expect(csp.get("default-src")).toEqual(["'self'"]);
  expect(csp.get("object-src")).toEqual(["'none'"]);
  expect(csp.get("base-uri")).toEqual(["'self'"]);
  expect(csp.get("form-action")).toEqual(["'none'"]);
  const script = csp.get("script-src") ?? [];
  expect(script).toContain("'self'");
  // Only the wasm-specific relaxation is allowed; never eval or inline script.
  for (const bad of ["'unsafe-eval'", "'unsafe-inline'", "'unsafe-hashes'", "data:", "blob:", "*", "'strict-dynamic'"]) {
    expect(script).not.toContain(bad);
  }
  expect(csp.get("connect-src")).toEqual(["'self'"]);
  // No third-party origins anywhere in the policy (static site, no CDN, no analytics).
  for (const [directive, values] of csp) {
    for (const v of values) {
      expect(v, `${directive} ${v}`).not.toMatch(/^(https?:|wss?:|\*)/i);
    }
  }
}

function inlineScripts(html: string): string[] {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attrs, body]) => !/\bsrc\s*=/.test(attrs!) || body!.trim() !== "")
    .map(([tag]) => tag);
}

describe("CSP emitted by the build plugin", () => {
  const built = cspHandler()(sourceHtml, {});

  it("is injected into index.html for production builds", () => {
    expect(sourceHtml).toContain("<!--%CSP%-->");
    expect(parseCsp(built)).toBeDefined();
  });

  it("is strict: no eval, no inline script, no third-party origins", () => {
    assertStrict(parseCsp(built)!);
  });

  it("is placed before any script so it governs all of them", () => {
    expect(built.indexOf("Content-Security-Policy")).toBeLessThan(built.indexOf("<script"));
  });

  it("index.html has no inline scripts (theme-init.js is an external file)", () => {
    expect(inlineScripts(sourceHtml)).toEqual([]);
  });

  it("sends no referrer", () => {
    expect(sourceHtml).toMatch(/<meta name="referrer" content="no-referrer"/);
  });

  it("SEC-03 (fixed): worker-src is 'self' only, no blob: workers", () => {
    expect(parseCsp(built)!.get("worker-src")).toEqual(["'self'"]);
  });

  it("SEC-02 (fixed): style-src avoids 'unsafe-inline'", () => {
    expect(parseCsp(built)!.get("style-src")).toEqual(["'self'"]);
  });

  it("SEC-05 (fixed): Trusted Types are required, and only the default policy may be created", () => {
    expect(parseCsp(built)!.get("require-trusted-types-for")).toEqual(["'script'"]);
    expect(parseCsp(built)!.get("trusted-types")).toEqual(["default"]);
  });
});

describe("Trusted Types default policy (SEC-05)", () => {
  const base = "https://risklens.example/app/index.html";
  const origin = "https://risklens.example";
  it("allows same-origin worker scripts (built .js and dev .ts)", () => {
    expect(allowScriptUrl("./assets/sim.worker-AB12.js", base, origin)).toBe("https://risklens.example/app/assets/sim.worker-AB12.js");
    expect(allowScriptUrl("/src/workers/sim.worker.ts?worker_file&type=module", base, origin)).toContain("sim.worker.ts");
  });
  it.each([
    "https://evil.example/x.js",
    "//evil.example/x.js",
    "data:text/javascript,alert(1)",
    "blob:https://risklens.example/1234",
    "javascript:alert(1)",
    "./assets/not-a-script.png",
  ])("rejects %s", (url) => {
    expect(() => allowScriptUrl(url, base, origin)).toThrow(TypeError);
  });
  it("defines no createHTML or createScript rule (HTML and script strings stay blocked)", () => {
    const src = readFileSync(appFile("src/ui/lib/trustedTypes.ts"), "utf8");
    expect(src).not.toMatch(/createHTML\s*:|createScript\s*:/);
    expect(readFileSync(appFile("src/main.tsx"), "utf8")).toMatch(/installTrustedTypesPolicy\(\);/);
  });
});

describe("hosting headers (SEC-01): dist/_headers", () => {
  const file = headersFile();
  it("sends the same CSP plus frame-ancestors 'none'", () => {
    expect(SECURITY_HEADERS["Content-Security-Policy"]).toBe(`${CSP}; frame-ancestors 'none'`);
    expect(file).toContain(`Content-Security-Policy: ${CSP}; frame-ancestors 'none'`);
  });
  it.each([
    ["X-Frame-Options", "DENY"],
    ["X-Content-Type-Options", "nosniff"],
    ["Referrer-Policy", "no-referrer"],
    ["Cross-Origin-Opener-Policy", "same-origin"],
  ])("sets %s: %s", (name, value) => {
    expect(file).toContain(`  ${name}: ${value}
`);
  });
  it("turns powerful features off", () => {
    for (const f of ["camera", "microphone", "geolocation", "payment"]) {
      expect(SECURITY_HEADERS["Permissions-Policy"]).toContain(`${f}=()`);
    }
  });
});

describe("theme-init.js (the only non-module script)", () => {
  const src = readFileSync(appFile("public/theme-init.js"), "utf8");
  it("only writes an allowlisted data-theme value", () => {
    expect(src).not.toMatch(/innerHTML|outerHTML|document\.write|eval\(|Function\(|insertAdjacentHTML/);
    expect(src).toMatch(/t === "light" \|\| t === "dark"/);
    expect(src).toMatch(/setAttribute\("data-theme", t\)/);
  });
});

describe.skipIf(!existsSync(distHtmlPath))("built app/dist/index.html", () => {
  const html = existsSync(distHtmlPath) ? readFileSync(distHtmlPath, "utf8") : "";

  it("carries the strict CSP", () => {
    const csp = parseCsp(html);
    expect(csp, "dist/index.html has no CSP meta tag").toBeDefined();
    assertStrict(csp!);
  });

  it.skipIf(!existsSync(appFile("dist/_headers")))("ships _headers with the same CSP and frame-ancestors", () => {
    expect(readFileSync(appFile("dist/_headers"), "utf8")).toBe(headersFile());
  });

  it("has no inline scripts and no third-party script or style URLs", () => {
    expect(inlineScripts(html)).toEqual([]);
    expect(html).not.toMatch(/<(script|link)\b[^>]*(src|href)="(https?:)?\/\//i);
  });
});
