// pretest / prebuild guard: builds the wasm engine only when app/src/engine-pkg is missing,
// so a fresh clone can run `npm test` / `npm run build` without a manual step.
// Cross-platform: plain Node, and it calls the repo's bash script (Git Bash on Windows).
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = join(app, "src", "engine-pkg");
const needed = ["engine.js", "engine_bg.wasm"].map((f) => join(pkg, f));

if (needed.every((f) => existsSync(f))) process.exit(0);

const script = join(app, "..", "scripts", "build-engine.sh");
if (!existsSync(script)) {
  console.error(
    `[ensure-engine] ${pkg} is missing and ${script} does not exist.\n` +
      "Build the engine first (see engine/README.md), e.g. `bash engine/build-wasm.sh` from the project root.",
  );
  process.exit(1);
}
console.log("[ensure-engine] src/engine-pkg is missing: building the engine with scripts/build-engine.sh …");
const r = spawnSync("bash", [script], { cwd: join(app, ".."), stdio: "inherit" });
if (r.error) {
  console.error(`[ensure-engine] could not start bash: ${r.error.message}. On Windows, install Git for Windows (Git Bash).`);
  process.exit(1);
}
process.exit(r.status ?? 1);
