// Local production demo: serves app/dist on 127.0.0.1 with the security headers from dist/_headers.
//   npm run serve                 (builds first; see package.json)
//   SERVE_PORT=8080 npm run serve
//   SERVE_HOST=0.0.0.0 npm run serve   (opt-in: reachable from a phone on the same Wi-Fi)
// Bound to loopback by default, so the demo is not exposed on the local network.
import { existsSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";
import { createStaticServer } from "./static-server.mjs";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const port = Number(process.env.SERVE_PORT ?? 4173);
const host = process.env.SERVE_HOST ?? "127.0.0.1";
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`SERVE_PORT must be a port number, got "${process.env.SERVE_PORT}".`);
  process.exit(2);
}
if (!existsSync(`${dist}index.html`)) {
  console.error("app/dist is missing: run `npm run build` first (`npm run serve` does this for you).");
  process.exit(2);
}
const { server, headerRules } = createStaticServer({ dist });
if (headerRules.length === 0) console.warn("warning: dist/_headers not found; serving WITHOUT security headers.");
server.on("error", (error) => {
  if (error.code === "EADDRINUSE") console.error(`Port ${port} is already in use. Try SERVE_PORT=${port + 1} npm run serve`);
  else console.error(`Server error: ${error.message}`);
  process.exit(1);
});
server.listen(port, host, () => {
  console.log(`RiskLens production build: http://localhost:${port}/  (security headers applied; Ctrl+C to stop)`);
  if (host !== "127.0.0.1" && host !== "localhost") {
    const lan = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal);
    for (const i of lan) console.log(`  on your network (phone on the same Wi-Fi): http://${i.address}:${port}/`);
    console.warn("  warning: reachable by every device on this network until you stop it.");
  }
});
