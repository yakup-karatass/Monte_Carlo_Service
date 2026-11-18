// Collects every English source string the interface can show, for the i18n completeness test.
// - literal keys: the strings a t()/tx()/tp() call can receive (the argument itself, both branches
//   of a ternary, the right side of && / || / ??, and "a" + "b" concatenations), not strings that
//   only appear in a condition;
// - table keys: prose strings inside the constant tables that are rendered through t(variable).
// Node only (tests); not part of the browser bundle.
import { createRequire } from "node:module";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

type Node = { type?: string; [k: string]: unknown };

/** Constant tables whose values are rendered through t(). */
export const TABLES = new Set([
  "NAV", "TITLES", "SUITE", "INTROS", "LEVEL_TITLES", "IGNORES", "MODES", "LEVELS", "QUICK_MIXES", "MODE_TEXT",
  "MODEL_TITLES", "STEPS", "PRESET_ASSETS", "ILLUSTRATIVE_ASSETS", "CATEGORIES", "MODEL_NAMES", "MODEL_SHORT", "MODEL_BLURBS",
  "SIMULATED", "PAST_PERIODS", "CRITERIA", "rows", "DISCLAIMER", "INTERVAL_SCOPE", "INTERVAL_PLAIN", "STRESS_TEST_PLAIN",
]);

function walk(node: unknown, fn: (n: Node) => void): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((n) => walk(n, fn));
  const n = node as Node;
  if (typeof n.type === "string") fn(n);
  for (const k of Object.keys(n)) walk(n[k], fn);
}

const isString = (n: Node) => (n.type === "Literal" || n.type === "StringLiteral") && typeof n.value === "string";

/** The strings an expression can evaluate to, where that is visible in the source. */
function results(node: unknown): string[] {
  const n = node as Node | undefined;
  if (!n || typeof n !== "object") return [];
  if (isString(n)) return [n.value as string];
  if (n.type === "TemplateLiteral") {
    const quasis = n.quasis as Array<{ value: { cooked: string } }>;
    return quasis.length === 1 ? [quasis[0]!.value.cooked] : [];
  }
  if (n.type === "ParenthesizedExpression") return results(n.expression);
  if (n.type === "ConditionalExpression") return [...results(n.consequent), ...results(n.alternate)];
  if (n.type === "LogicalExpression") return [...results(n.left), ...results(n.right)];
  if (n.type === "BinaryExpression" && n.operator === "+") {
    const l = results(n.left), r = results(n.right);
    return l.length === 1 && r.length === 1 ? [l[0]! + r[0]!] : [];
  }
  return [];
}

const prose = (s: string) => /[A-Za-z]{2,}/.test(s) && (/\s/.test(s.trim()) || /^[A-Z][a-z]/.test(s));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return /__tests__|mocks|^test$/.test(name) ? [] : sourceFiles(p);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.|keys\.ts$|^tr.*\.ts$/.test(name) ? [p] : [];
  });
}

export interface FoundKey {
  key: string;
  file: string;
}

/** Every English string src/ui can pass to t()/tx()/tp(), with the file it came from. */
export function collectKeys(uiDir: string): FoundKey[] {
  const require = createRequire(import.meta.url);
  const { parseSync } = require("rolldown/experimental") as { parseSync: (f: string, s: string, o: object) => { program: unknown } };
  const out: FoundKey[] = [];
  for (const file of sourceFiles(uiDir)) {
    const src = readFileSync(file, "utf8");
    const { program } = parseSync(file, src, { lang: file.endsWith(".tsx") ? "tsx" : "ts" });
    walk(program, (n) => {
      if (n.type === "CallExpression") {
        const callee = n.callee as Node;
        const name = callee?.type === "Identifier" ? (callee.name as string) : "";
        const args = n.arguments as unknown[];
        if (name === "t" || name === "tx") results(args[0]).forEach((key) => out.push({ key, file }));
        if (name === "tp") [args[1], args[2]].forEach((a) => results(a).forEach((key) => out.push({ key, file })));
      }
      if (n.type === "VariableDeclarator") {
        const id = n.id as Node;
        if (id?.type === "Identifier" && TABLES.has(id.name as string)) {
          walk(n.init, (m) => {
            if (isString(m) && prose(m.value as string)) out.push({ key: m.value as string, file });
          });
        }
      }
    });
  }
  return out;
}
