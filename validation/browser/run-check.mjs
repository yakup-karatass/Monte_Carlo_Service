// Runs the browser check headless in a Chromium browser over the DevTools protocol and prints
// the JSON report. Needs the dev server from vite.config.mjs running on port 5199.
//   node validation/browser/run-check.mjs [path-to-chrome-or-edge]
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const browser = process.argv[2] ?? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const port = 9333;
const proc = spawn(browser, [
  "--headless=new", "--disable-gpu", "--no-first-run", `--remote-debugging-port=${port}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "engine-check-"))}`, "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(200);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((t) => t.type === "page");
    } catch { /* browser still starting */ }
  }
  if (!target) throw new Error("browser did not start");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    if (msg.method === "Runtime.consoleAPICalled") console.error("[console]", msg.params.args.map((a) => a.value ?? a.description).join(" "));
    if (msg.method === "Runtime.exceptionThrown") console.error("[exception]", msg.params.exceptionDetails.exception?.description);
  });
  const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send("Runtime.enable");
  await send("Page.navigate", { url: "http://localhost:5199/" });
  const started = Date.now();
  while (Date.now() - started < 180_000) {
    await sleep(500);
    const res = await send("Runtime.evaluate", {
      expression: "(() => { const o = document.getElementById('out'); return o && o.dataset.done ? o.textContent : null })()",
      returnByValue: true,
    });
    const value = res.result?.result?.value;
    if (value) { console.log(value); break; }
  }
  ws.close();
} finally {
  proc.kill();
}
