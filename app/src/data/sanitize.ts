// Sanitizers for untrusted text and JSON (CSV uploads, fetched data files, IndexedDB rows).
// React escapes text, so these are defence in depth: they stop text that could be misread
// (bidi overrides, invisible characters), re-executed (spreadsheet formulas when results are
// exported or copied) or used to pollute prototypes.

/** C0/C1 controls except tab/newline, plus DEL. */
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;
/** Bidirectional overrides/isolates and zero-width characters (Trojan Source, spoofed names). */
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
/** First characters that make a spreadsheet treat a cell as a formula (OWASP CSV injection),
 *  including full-width variants that some spreadsheet apps normalise. */
const FORMULA_START = /^[=+\-@\t\r\uff1d\uff0b\uff0d\uff20]/;

export const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

/** Removes control, bidi and zero-width characters; normalises to NFC. */
export function stripUnsafeChars(s: string): string {
  return s.normalize("NFC").replace(CONTROL, "").replace(INVISIBLE, "");
}

export function looksLikeFormula(s: string): boolean {
  return FORMULA_START.test(s);
}

/** Text safe to echo in a message: unsafe characters removed, formula start neutralised with a
 *  leading apostrophe, truncated with an ellipsis. */
export function displayText(s: string, max = 40): string {
  let t = stripUnsafeChars(String(s)).replace(/[\t\n\r]/g, " ");
  if (looksLikeFormula(t)) t = "'" + t;
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

/** A label we are willing to show and store: no control/bidi/zero-width characters, no HTML
 *  markup characters, not empty, not formula-like. */
export function isSafeLabel(s: string): boolean {
  return (
    typeof s === "string" &&
    s.trim() !== "" &&
    stripUnsafeChars(s) === s.normalize("NFC") &&
    !/[\t\n\r<>]/.test(s) &&
    !looksLikeFormula(s)
  );
}

const MAX_FILE_NAME = 100;

/** Base name only (browsers may pass "C:\\fakepath\\x.csv"), unsafe characters removed, a formula
 *  start neutralised, at most 100 characters (the extension is kept when shortening). */
export function safeFileName(name: string | undefined): string {
  let base = stripUnsafeChars(String(name ?? "")).replace(/[\t\n\r]/g, " ");
  base = base.split(/[\\/]/).pop()!.trim();
  if (base === "" || base === "." || base === "..") return "upload.csv";
  if (looksLikeFormula(base)) base = "'" + base;
  if (base.length > MAX_FILE_NAME) {
    const dot = base.lastIndexOf(".");
    const ext = dot > 0 && base.length - dot <= 10 ? base.slice(dot) : "";
    base = base.slice(0, MAX_FILE_NAME - ext.length) + ext;
  }
  return base;
}

/** Walks a parsed JSON value; throws on forbidden keys or excessive nesting. */
export function assertNoForbiddenKeys(value: unknown, maxDepth = 32): void {
  const walk = (v: unknown, depth: number): void => {
    if (depth > maxDepth) throw new Error("JSON is nested too deeply");
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
    } else if (typeof v === "object" && v !== null) {
      for (const k of Object.keys(v)) {
        if (FORBIDDEN_KEYS.has(k)) throw new Error(`JSON contains the forbidden key "${k}"`);
        walk((v as Record<string, unknown>)[k], depth + 1);
      }
    }
  };
  walk(value, 0);
}

/** JSON.parse that rejects "__proto__", "constructor" and "prototype" keys at any depth. */
export function safeJsonParse(text: string): unknown {
  const value: unknown = JSON.parse(text);
  assertNoForbiddenKeys(value);
  return value;
}

export const isPlainObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype;

/** True if every own key of `o` is in `allowed`. */
export function hasOnlyKeys(o: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(o).every((k) => allowed.includes(k));
}

/** https URL or empty string (no http:, javascript:, data:, etc.; SEC-10). */
export function isSafeUrl(u: unknown): boolean {
  if (u === "") return true;
  if (typeof u !== "string" || u.length > 2000) return false;
  try {
    const p = new URL(u);
    return p.protocol === "https:";
  } catch {
    return false;
  }
}
