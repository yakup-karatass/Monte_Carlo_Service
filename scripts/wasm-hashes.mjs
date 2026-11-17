#!/usr/bin/env node
// SEC-11: ties the archived engine binaries in app/public/engine/ to a committed hash manifest.
//   node scripts/wasm-hashes.mjs check            every engine-*.wasm is listed and matches (exit 1 if not)
//   node scripts/wasm-hashes.mjs record <version> (re)records the hash of engine-<version>.wasm only;
//                                                 scripts/build-engine.sh calls it for the version it built
// `record` touches only the version given; the other entries are kept as they are.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "app", "public", "engine");
const manifestPath = join(dir, "SHA256SUMS");

function readManifest() {
  const map = new Map();
  if (!existsSync(manifestPath)) return map;
  for (const line of readFileSync(manifestPath, "utf8").split("\n")) {
    const m = /^([0-9a-f]{64}) {2}(engine-[0-9A-Za-z.+-]+\.wasm)$/.exec(line.trim());
    if (m) map.set(m[2], m[1]);
    else if (line.trim()) throw new Error(`bad SHA256SUMS line: ${line}`);
  }
  return map;
}
function writeManifest(map) {
  const lines = [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([f, h]) => `${h}  ${f}`);
  writeFileSync(manifestPath, lines.join("\n") + "\n");
}
const hashOf = (file) => createHash("sha256").update(readFileSync(join(dir, file))).digest("hex");
const wasmFiles = () => readdirSync(dir).filter((f) => /^engine-.*\.wasm$/.test(f)).sort();

const [cmd, version] = process.argv.slice(2);
const manifest = readManifest();
if (cmd === "check") {
  const problems = [];
  for (const f of wasmFiles()) {
    if (!manifest.has(f)) problems.push(`${f}: not listed in SHA256SUMS`);
    else if (manifest.get(f) !== hashOf(f)) problems.push(`${f}: hash differs from SHA256SUMS`);
  }
  for (const f of manifest.keys()) if (!existsSync(join(dir, f))) problems.push(`${f}: listed but missing`);
  if (problems.length) {
    console.error("wasm hash check FAILED:\n  " + problems.join("\n  "));
    process.exit(1);
  }
  console.log(`wasm hash check: ${manifest.size} archived engine binaries match SHA256SUMS`);
} else if (cmd === "record" && version) {
  const f = `engine-${version}.wasm`;
  const h = hashOf(f);
  if (manifest.get(f) !== h) console.log(`SHA256SUMS: ${f} -> ${h}${manifest.has(f) ? ` (was ${manifest.get(f)})` : ""}`);
  manifest.set(f, h);
  writeManifest(manifest);
} else {
  console.error("usage: wasm-hashes.mjs check | record <version>");
  process.exit(2);
}
