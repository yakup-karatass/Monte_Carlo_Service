// Static server for app/dist that applies dist/_headers like Cloudflare Pages does.
// Shared by `npm run serve` (local production demo) and the e2e harness, so the demo and the
// test exercise the same header semantics (LAUNCH_PLAN.md T3).
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

/** Parse a Cloudflare-style `_headers` file into [{ pattern, headers }]. */
export function parseHeaders(text) {
  const rules = [];
  let current;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) rules.push((current = { pattern: line.trim(), headers: {} }));
    else if (current) {
      const i = line.indexOf(":");
      if (i > 0) current.headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  return rules;
}

const matches = (pattern, path) => (pattern.endsWith("*") ? path.startsWith(pattern.slice(0, -1)) : path === pattern);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".wasm": "application/wasm", ".svg": "image/svg+xml", ".map": "application/json", ".png": "image/png",
};

/**
 * Create (not start) a server for `dist`.
 * @param {{ dist: string, useHeaders?: boolean }} options  useHeaders=false serves without _headers (e2e self-test).
 */
export function createStaticServer({ dist, useHeaders = true }) {
  const root = normalize(dist.endsWith("/") || dist.endsWith("\\") ? dist : `${dist}/`);
  const headersFile = join(root, "_headers");
  const rules = useHeaders && existsSync(headersFile) ? parseHeaders(readFileSync(headersFile, "utf8")) : [];
  const server = createServer((req, res) => {
    let urlPath;
    try {
      urlPath = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain" }).end("bad request");
      return;
    }
    const rel = urlPath === "/" ? "index.html" : urlPath.slice(1);
    const file = normalize(join(root, rel));
    if (!file.startsWith(root) || rel.startsWith("_headers") || !existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("not found");
      return;
    }
    let body;
    try {
      body = readFileSync(file);
    } catch {
      res.writeHead(500, { "Content-Type": "text/plain" }).end("read error");
      return;
    }
    const headers = { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" };
    for (const rule of rules) if (matches(rule.pattern, urlPath)) Object.assign(headers, rule.headers);
    headers["Cache-Control"] = "no-store"; // always serve the current build
    res.writeHead(200, headers).end(body);
  });
  return { server, headerRules: rules };
}
