// @vitest-environment node
// The local production server (`npm run serve`, e2e) applies dist/_headers and never serves outside dist/.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script without type declarations
import { createStaticServer, parseHeaders } from "../../scripts/static-server.mjs";

let base = "";
let dir = "";
let close: () => void = () => undefined;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "risklens-static-"));
  const dist = join(dir, "dist");
  mkdirSync(join(dist, "assets"), { recursive: true });
  writeFileSync(join(dist, "index.html"), "<!doctype html><title>t</title>");
  writeFileSync(join(dist, "assets", "a.js"), "export {};");
  writeFileSync(join(dir, "secret.txt"), "outside dist");
  // CRLF on purpose: a Windows checkout must not drop the headers.
  writeFileSync(join(dist, "_headers"), "/*\r\n  X-Frame-Options: DENY\r\n  Content-Security-Policy: frame-ancestors 'none'\r\n");
  const { server } = createStaticServer({ dist });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => server.close();
});
afterAll(() => {
  close();
  rmSync(dir, { recursive: true, force: true });
});

describe("static server", () => {
  it("serves index.html with the _headers rules applied", async () => {
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
  });

  it("never serves the _headers file or anything outside dist", async () => {
    expect((await fetch(`${base}/_headers`)).status).toBe(404);
    expect((await fetch(`${base}/%2e%2e/secret.txt`)).status).toBe(404);
    expect((await fetch(`${base}/..%2fsecret.txt`)).status).toBe(404);
    expect((await fetch(`${base}/assets`)).status).toBe(404);
  });

  it("answers a malformed URL with 400 instead of crashing", async () => {
    expect((await fetch(`${base}/%E0%A4%A`)).status).toBe(400);
    expect((await fetch(`${base}/assets/a.js`)).status).toBe(200); // still alive
  });

  it("parses _headers with LF or CRLF endings and ignores comments", () => {
    const rules = parseHeaders("# c\n/*\n  A: 1\r\n/x\n\tB: 2\n");
    expect(rules).toEqual([
      { pattern: "/*", headers: { A: "1" } },
      { pattern: "/x", headers: { B: "2" } },
    ]);
  });
});
