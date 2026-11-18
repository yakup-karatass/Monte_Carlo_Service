// Full-app end-to-end test of the PRODUCTION build in headless Edge/Chrome (no extra npm packages:
// plain DevTools protocol over Node's built-in WebSocket).
//   npm run e2e                    (from app/: builds, then runs this file)
//   node e2e/run-e2e.mjs [browser] (needs app/dist; browser defaults to Edge, or $E2E_BROWSER)
//   node e2e/run-e2e.mjs https://your-project.pages.dev [browser] (checks a live deployment)
// Local mode serves app/dist with the headers from dist/_headers; URL mode checks the supplied site.
// Both modes check:
//   1. the landing page is visible fast (first contentful paint, hero drawn in one pass);
//   2. the beginner 3-step flow runs with the default presets and shows answer-first results/levers;
//   3. the wizard runs with each of the 4 models on the bundled snapshot; the results show a
//      headline, the beginner explanations, the disclaimer and the model-specific assumption
//      (ν, replay windows, bootstrap block length);
//   3. the Validation page renders the real report.json, its convergence chart and the
//      calibration table, including the "bands too narrow" finding;
//   4. a saved scenario survives a reload;
//   5. no console errors, no uncaught exceptions, no CSP / Trusted Types violations;
//   6. a cross-origin page cannot frame the app (frame-ancestors 'none').
// Exit status 0 only if every check passed. A JSON summary is printed at the end.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createStaticServer } from "../scripts/static-server.mjs";
import { createServer } from "node:http"; // the cross-origin framing page (step 6)
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const PORT = Number(process.env.E2E_PORT ?? 5299);
const CDP_PORT = Number(process.env.E2E_CDP_PORT ?? 9334);
const args = process.argv.slice(2);
const targetUrl = args.find((arg) => /^https?:\/\//i.test(arg));
if (targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
  } catch {
    console.error("Pass a valid HTTP(S) site URL, without credentials.");
    process.exit(2);
  }
}
const browserArg = args.find((arg) => arg !== targetUrl && !arg.startsWith("--"));
const BROWSERS = [
  browserArg,
  process.env.E2E_BROWSER,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/microsoft-edge",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
].filter(Boolean);
const MODELS = ["lognormal", "studentT", "bootstrap", "replay"];
const DEFAULT_SNAPSHOT_ID = "2026-11-17-221ae6";

if (!targetUrl && !existsSync(join(dist, "index.html"))) {
  console.error("app/dist is missing: run `npm run build` first (or `npm run e2e`).");
  process.exit(2);
}
const browserPath = BROWSERS.find((b) => existsSync(b));
if (!browserPath) {
  console.error("No Edge/Chrome found; pass its path as the first argument or set E2E_BROWSER.");
  process.exit(2);
}

/* ---------- static server with the _headers file (shared with `npm run serve`) ---------- */
// E2E_NO_HEADERS=1 serves without _headers (self-test: the framing check must then fail).
const { server } = createStaticServer({ dist, useHeaders: process.env.E2E_NO_HEADERS !== "1" });
if (!targetUrl) await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const APP = targetUrl ?? `http://localhost:${PORT}/`;

/* ---------- browser + DevTools protocol ---------- */
const profile = mkdtempSync(join(tmpdir(), "risklens-e2e-"));
const browser = spawn(browserPath, [
  "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
  "--window-size=1280,900", "--lang=en-US", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const problems = { consoleErrors: [], exceptions: [], cspViolations: [] };
let expectFrameBlock = false;
let probing = false; // the deliberate Trusted Types probe in step 5b
const probeViolations = [];
let frameBlockSeen = false;

function check(name, ok, detail = "") {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

let ws;
let nextId = 0;
const pending = new Map();
function send(method, params = {}, timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`DevTools command ${method} timed out after ${timeoutMs} ms`));
    }, timeoutMs);
    pending.set(id, {
      resolve: (value) => { clearTimeout(timer); resolve(value); },
      reject: (error) => { clearTimeout(timer); reject(error); },
    });
    try {
      ws.send(JSON.stringify({ id, method, params }));
    } catch (error) {
      pending.delete(id);
      clearTimeout(timer);
      reject(error);
    }
  });
}

async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`evaluate failed: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result?.value;
}

async function waitFor(expression, timeoutMs = 30_000, what = expression) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const v = await evaluate(expression).catch(() => undefined);
    if (v) return v;
    await sleep(100);
  }
  throw new Error(`timed out after ${timeoutMs} ms waiting for ${what}`);
}

// Helpers injected into the page under test (CDP scripts are not subject to the page's CSP).
const PAGE_HELPERS = `
  window.__cspViolations = [];
  document.addEventListener("securitypolicyviolation", (e) =>
    window.__cspViolations.push(e.violatedDirective + " " + (e.blockedURI || "") + " " + (e.sample || "")));
  window.__e2e = {
    visible(el) { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; },
    byText(selector, re) {
      const rx = new RegExp(re);
      return [...document.querySelectorAll(selector)].find((el) => rx.test(el.textContent || ""));
    },
    click(selector, re) {
      const el = re ? this.byText(selector, re) : document.querySelector(selector);
      if (!el) throw new Error("no element " + selector + (re ? " /" + re + "/" : ""));
      if (el.disabled) throw new Error("disabled: " + selector + (re ? " /" + re + "/" : ""));
      el.click();
      return true;
    },
    setValue(el, value) {
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, String(value));
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
      return true;
    },
    setChecked(el, on) { if (el.checked !== on) el.click(); return el.checked === on; },
    stepTitle() { return document.querySelector(".step-panel h2")?.textContent || ""; },
  };
`;

async function openPage(url) {
  await send("Page.navigate", { url });
  await waitFor("document.readyState === 'complete' && !!window.__e2e", 30_000, `load of ${url}`);
}

async function continueTo(stepRe) {
  await evaluate(`window.__e2e.click(".step-nav .btn-primary", "^Continue to")`);
  await waitFor(`new RegExp(${JSON.stringify(stepRe)}, "i").test(window.__e2e.stepTitle())`, 10_000, `step ${stepRe}`);
}

async function runWizard(model) {
  await evaluate(`location.hash = "#/plan"`);
  await waitFor(`/Plan|money/i.test(window.__e2e.stepTitle()) || !!document.querySelector(".stepper")`, 10_000, "wizard");
  // Always start from the first step.
  await evaluate(`document.querySelector(".stepper li button").click()`);
  await continueTo("invest");
  await evaluate(`document.querySelector("details.advanced").open = true`);
  await evaluate(`window.__e2e.setChecked(document.querySelector('input[name="dataMode"][value="snapshot"]'), true)`);
  await waitFor(`!!document.querySelector('input[name="snapshot"]')`, 10_000, "snapshot list");
  await evaluate(`(() => {
    const boxes = [...document.querySelectorAll('input[name="snapshot"]')];
    const selected = boxes.find((x) => x.checked) ?? boxes[0];
    if (!selected) throw new Error("no bundled snapshot is available");
    window.__e2e.setChecked(selected, true);
  })()`);
  await evaluate(`(() => {
    const auto = [...document.querySelectorAll('input[type="checkbox"]')].find((x) => x.closest("label")?.textContent?.includes("Choose the models for me"));
    if (auto?.checked) window.__e2e.setChecked(auto, false);
  })()`);
  // Exactly one model: tick the target first, then untick the others.
  await evaluate(`(() => {
    const box = (m) => document.querySelector('input[aria-describedby="model-' + m + '-note"]');
    if (!box(${JSON.stringify(model)})) throw new Error("no checkbox for ${model}");
    window.__e2e.setChecked(box(${JSON.stringify(model)}), true);
    for (const m of ${JSON.stringify(MODELS)}) if (m !== ${JSON.stringify(model)}) window.__e2e.setChecked(box(m), false);
    return true;
  })()`);
  await evaluate(`window.__e2e.setValue(document.getElementById("pathCount"), 10000)`);
  await continueTo("review");
  await evaluate(`window.__e2e.click(".step-body .btn-primary", "Run the simulation")`);
  await waitFor(`location.hash === "#/results"`, 5_000, "results route");
  await waitFor(`!!window.__e2e.byText(".final-badge", "Final result") && !!document.querySelector('[data-testid="headline"]')`, 120_000, `final result (${model})`);
}

async function runBeginnerFlow() {
  await evaluate(`location.hash = "#/plan"`);
  await waitFor(`!!document.querySelector(".stepper")`, 10_000, "beginner wizard");
  await evaluate(`document.querySelector(".stepper li button").click()`);
  const steps = await evaluate(`document.querySelectorAll(".stepper li").length`);
  check("beginner wizard: three steps", steps === 3, `${steps} steps`);
  await continueTo("invest");
  await waitFor(`!!document.querySelector('input[name="presetLevel"]')`, 15_000, "beginner ranges");
  const basis = await evaluate(`document.querySelector('[data-testid="preset-source"]')?.textContent ?? ""`);
  check("beginner wizard: preset method and today's-money disclosure", /20-year|20 year/i.test(basis) && /today.s money/i.test(basis) && /US history only/i.test(basis));
  await continueTo("review");
  await evaluate(`window.__e2e.click(".step-body .btn-primary", "Run the simulation")`);
  await waitFor(`location.hash === "#/results"`, 5_000, "beginner results route");
  await waitFor(`!!window.__e2e.byText(".final-badge", "Final result") && !!document.querySelector('[data-testid="headline"]')`, 120_000, "beginner final result");
  await waitFor(`!!document.querySelector('[data-testid="levers-time"]')`, 120_000, "sensitivity comparisons");
  const result = await evaluate(`(() => {
    const q = (s) => document.querySelector(s);
    const headline = q('[data-testid="headline"]');
    const cards = q('.answer-cards'), levers = q('[data-testid="levers"]'), fan = q('#fan-title'), details = q('details.show-details');
    const below = (a, b) => !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    return {
      headline: !!headline,
      order: below(cards, levers) && below(levers, fan) && below(fan, details),
      doneLevers: document.querySelectorAll('[data-testid^="lever-"][data-status="done"]').length,
      warnings: [...document.querySelectorAll('.notice-warn')].filter((n) => !n.closest('details')).length,
      detailsClosed: details?.open === false,
    };
  })()`);
  check("beginner results: headline and answer-first order", result.headline && result.order);
  const leverTime = await evaluate(`document.querySelector('[data-testid="levers-time"]')?.textContent?.match(/(\\d+) re-runs in ([\\d.]+) s/)?.slice(1) ?? null`);
  check("beginner results: all eight levers finish", result.doneLevers === 8, `${result.doneLevers} complete${leverTime ? `, ${leverTime[0]} re-runs in ${leverTime[1]} s` : ""}`);
  check("beginner results: at most one warning above the fold", result.warnings <= 1, `${result.warnings} warnings`);
  check("beginner results: details start folded", result.detailsClosed);
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const mobile = await evaluate(`(() => { const r = document.querySelector('[data-testid="headline"]')?.getBoundingClientRect(); return !!r && r.top >= 0 && r.bottom <= innerHeight; })()`);
  check("beginner results: headline visible at 390 px", mobile);
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
}

try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await sleep(200);
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
      target = list.find((t) => t.type === "page");
    } catch { /* browser still starting */ }
  }
  if (!target) throw new Error("the browser did not start");
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener("open", r, { once: true }); ws.addEventListener("error", j, { once: true }); });
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(`${msg.error.message}`));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === "Runtime.consoleAPICalled" && (msg.params.type === "error" || msg.params.type === "assert")) {
      problems.consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
    }
    if (msg.method === "Runtime.exceptionThrown") {
      problems.exceptions.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    }
    if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
      const text = msg.params.entry.text;
      if (expectFrameBlock && /frame-ancestors|X-Frame-Options|refused to (display|frame)/i.test(text)) frameBlockSeen = true;
      else if (/Content Security Policy|Trusted Type|TrustedScriptURL|TrustedHTML/i.test(text)) (probing ? probeViolations : problems.cspViolations).push(text);
      else problems.consoleErrors.push(`[${msg.params.entry.source}] ${text}${msg.params.entry.url ? ` (${msg.params.entry.url})` : ""}`);
    }
  });
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Page.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: PAGE_HELPERS });

  /* 1. landing */
  const t0 = Date.now();
  await openPage(APP);
  await waitFor(`window.__e2e.visible(document.getElementById("hero-title"))`, 10_000, "hero title");
  const wallMs = Date.now() - t0;
  // The paint entry is recorded asynchronously after the frame; wait for it (bounded) instead of racing it.
  // The 1,500 ms threshold below is unchanged; this only avoids reading the timeline too early.
  const fcp = await waitFor(`performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null`, 3_000, "paint timing entry")
    .catch(() => null);
  check("landing: hero visible fast", fcp !== null && fcp < 1500 && wallMs < 5000, `first contentful paint ${fcp?.toFixed(0)} ms, load-to-visible ${wallMs} ms`);
  const drawn = await evaluate(`(() => {
    const c = document.querySelector('[data-testid="hero-canvas"]'); if (!c || !c.width) return 0;
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0;
    for (let i = 3; i < d.length; i += 4 * 16) if (d[i] > 0) n++; return n; })()`);
  check("landing: fan graphic drawn in one pass", drawn > 100, `${drawn} sampled non-transparent pixels right after load`);
  check("landing: disclaimer present", await evaluate(`/not investment advice/i.test(document.body.textContent)`));
  /* 1b. language switch: Turkish and back (choice is remembered across a reload) */
  await evaluate(`[...document.querySelectorAll(".lang-btn")].find((b) => b.textContent === "TR").click()`);
  await waitFor(`document.documentElement.lang === "tr"`, 5_000, "Turkish interface");
  const tr = await evaluate(`({ hero: document.getElementById("hero-title")?.textContent ?? "", nav: document.querySelector(".main-nav")?.textContent ?? "" })`);
  await send("Page.reload");
  await waitFor(`document.readyState === "complete" && !!window.__e2e && document.documentElement.lang === "tr"`, 15_000, "Turkish after reload");
  check("language: Turkish interface and remembered after reload", /Yatırım yapmadan önce/.test(tr.hero) && /Yöntem/.test(tr.nav), tr.hero.slice(0, 60));
  await evaluate(`[...document.querySelectorAll(".lang-btn")].find((b) => b.textContent === "EN").click()`);
  await waitFor(`document.documentElement.lang === "en"`, 5_000, "English interface");

  /* 2. the 3-step beginner journey and sensitivity panel */
  try {
    await runBeginnerFlow();
  } catch (e) {
    check("beginner flow", false, e.message);
  }

  /* 3. one run per model */
  for (const model of MODELS) {
    try {
      await runWizard(model);
      const r = await evaluate(`(() => {
        const q = (s) => document.querySelector(s);
        return {
          headline: q('[data-testid="headline"]')?.textContent?.trim() ?? "",
          lineKey: !!q('[data-testid="line-key"]') || !!q('[data-testid="guide"]'),
          guide: !!q('[data-testid="guide"]'),
          disclaimer: !!q('[data-testid="disclaimer"]'),
          assumptions: q('[data-testid="assumptions"]')?.textContent ?? "",
          dof: q('[data-testid="student-t-dof"]')?.textContent ?? null,
          windows: q('[data-testid="replay-windows"]')?.textContent ?? null,
          block: q('[data-testid="block-length"]')?.textContent ?? null,
          counter: q('[data-testid="path-counter"]')?.textContent ?? "",
        };
      })()`);
      const specific =
        model === "studentT" ? /ν = 5/.test(r.dof ?? "") :
        model === "replay" ? /overlapping/.test(r.windows ?? "") :
        model === "bootstrap" ? !!r.block : r.dof === null && r.windows === null;
      check(`run ${model}: headline`, r.headline.length > 10, r.headline.slice(0, 90));
      check(`run ${model}: beginner explanations + disclaimer`, r.lineKey && r.guide && r.disclaimer);
      check(`run ${model}: model-specific assumption shown`, specific, r.dof ?? r.windows ?? r.block ?? "lognormal: none expected");
      check(`run ${model}: default snapshot named on the assumptions card`, r.assumptions.includes(DEFAULT_SNAPSHOT_ID), r.counter);
    } catch (e) {
      check(`run ${model}`, false, e.message);
    }
  }

  /* 4. saved scenario survives a reload (results page of the last run is open) */
  try {
    const name = `E2E scenario ${Date.now()}`;
    await evaluate(`window.__e2e.setValue(document.getElementById("scenario-name"), ${JSON.stringify(name)})`);
    await evaluate(`window.__e2e.click("form button[type=submit]", "Save scenario")`);
    await waitFor(`/saved/i.test(document.querySelector('form [role="status"]')?.textContent || "")`, 10_000, "saved status");
    await send("Page.reload", { ignoreCache: true });
    await waitFor("document.readyState === 'complete' && !!window.__e2e", 30_000, "reload");
    await evaluate(`location.hash = "#/saved"`);
    const found = await waitFor(`!!window.__e2e.byText(".saved-name", ${JSON.stringify(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))})`, 10_000, "saved scenario after reload").catch(() => false);
    check("saved scenario survives a reload", found, name);
  } catch (e) {
    check("saved scenario survives a reload", false, e.message);
  }

  /* 3. validation page with the real report */
  try {
    const reportResponse = await fetch(new URL("validation/report.json", APP));
    if (!reportResponse.ok) throw new Error(`could not load validation/report.json (HTTP ${reportResponse.status})`);
    const report = await reportResponse.json();
    await evaluate(`location.hash = "#/validation"`);
    await waitFor(`!!document.querySelector('[data-testid="report"]')`, 15_000, "validation report");
    const v = await evaluate(`(() => ({
      summary: document.querySelector('[aria-label="Summary"]')?.textContent ?? "",
      convergence: [...document.querySelectorAll('[role="img"]')].map((e) => e.getAttribute("aria-label") || "").filter((l) => /V7/.test(l)),
      calibration: [...document.querySelectorAll("table")].find((t) => /Calibration backtest/.test(t.querySelector("caption")?.textContent || ""))?.textContent ?? "",
      finding: document.querySelector('[data-testid="calibration-finding"]')?.textContent ?? "",
      rows: document.querySelectorAll("table tbody tr").length,
      caseRows: [...document.querySelectorAll("table")].find((t) => /Validation cases/.test(t.querySelector("caption")?.textContent || ""))?.querySelectorAll("tbody tr").length ?? 0,
      pager: !!document.querySelector(".pager"),
    }))()`);
    // Approved calibration target (gates C1/C2): 85–95% inside the nominal 90% band.
    const covs = report.calibration.map((c) => c.coverage90);
    const narrow = covs.filter((x) => x < 0.85), wide = covs.filter((x) => x > 0.95);
    check("validation: summary matches report.json", v.summary.includes(`${report.summary.passed} passed`) && v.summary.includes(`${report.summary.failed} failed`), v.summary.replace(/\s+/g, " ").slice(0, 80));
    check("validation: convergence chart rendered", v.convergence.length > 0, v.convergence[0]?.slice(0, 90));
    check("validation: calibration table marks bands outside the target", (narrow.length === 0 || /band too narrow/.test(v.calibration)) && (wide.length === 0 || /band too wide/.test(v.calibration)));
    check(
      "validation: calibration finding states the measured result plainly",
      narrow.length + wide.length === 0 || new RegExp(`${narrow.length + wide.length} of ${covs.length} checks landed outside the 85–95% target`).test(v.finding),
      v.finding.slice(0, 120),
    );
    check("validation: cases are paginated (at most 10 rows per page)", v.caseRows <= 10 && (report.cases.length <= 10 || v.pager), `${v.caseRows} rows`);
  } catch (e) {
    check("validation page", false, e.message);
  }

  /* 5. violations collected on every page so far */
  const pageViolations = await evaluate(`window.__cspViolations`);
  problems.cspViolations.push(...pageViolations);
  check("no console errors", problems.consoleErrors.length === 0, problems.consoleErrors.slice(0, 3).join(" | "));
  check("no uncaught exceptions", problems.exceptions.length === 0, problems.exceptions.slice(0, 3).join(" | "));
  check("no CSP / Trusted Types violations", problems.cspViolations.length === 0, problems.cspViolations.slice(0, 3).join(" | "));

  /* 5b. the policy is really enforced: an HTML string sink is blocked by Trusted Types, and a
         cross-origin worker URL is refused by the default policy (proves the checks above can fail) */
  probing = true;
  const enforced = await evaluate(`(() => {
    const out = {};
    try { document.createElement("div").innerHTML = "<b>x</b>"; out.html = "allowed"; } catch (e) { out.html = e.name; }
    try { new Worker("https://evil.example/w.js"); out.worker = "allowed"; } catch (e) { out.worker = e.name; }
    return out;
  })()`);
  await sleep(300);
  probing = false;
  check("Trusted Types enforced (innerHTML string and foreign worker URL blocked)", enforced.html === "TypeError" && enforced.worker !== "allowed", JSON.stringify(enforced));

  /* 6. framing from another origin is refused (frame-ancestors 'none' header) */
  expectFrameBlock = true;
  const framer = createServer((_req, res) =>
    res.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html><iframe src="${APP}" width="400" height="300"></iframe>`),
  );
  await new Promise((r) => framer.listen(PORT + 1, "127.0.0.1", r));
  try {
    await send("Page.navigate", { url: `http://127.0.0.1:${PORT + 1}/` });
    await sleep(2500);
    const tree = await send("Page.getFrameTree");
    const child = tree.frameTree.childFrames?.[0]?.frame;
    check("framing by another origin is refused", frameBlockSeen || !!child?.unreachableUrl, `child frame: ${child ? (child.unreachableUrl ? `unreachable (${child.unreachableUrl})` : child.url) : "none"}${frameBlockSeen ? "; block logged" : ""}`);
  } finally {
    framer.close();
  }
} catch (e) {
  check("e2e harness", false, e.stack ?? String(e));
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  browser.kill();
  if (server.listening) server.close();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold files */ }
}

const failed = results.filter((r) => !r.ok);
console.log(JSON.stringify({ browser: browserPath.split(/[\\/]/).pop(), passed: results.length - failed.length, failed: failed.length, problems, expectedProbeViolations: probeViolations.length }, null, 2));
process.exit(failed.length === 0 ? 0 : 1);
