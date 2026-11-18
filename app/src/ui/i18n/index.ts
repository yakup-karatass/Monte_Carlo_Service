// Interface language (English and Turkish). No dependency: the English text is the key, and
// TR maps it to Turkish. A missing entry falls back to English, so the site never shows a raw key;
// `i18n.test.ts` checks that every literal passed to t() has a Turkish entry.
//   t("Results")                          -> "Sonuçlar" in Turkish
//   t("{n} checks failed", { n: "2" })    -> placeholders in braces, filled after lookup
import { useSyncExternalStore } from "react";
import { setFormatLocale } from "../lib/format";
import { TR } from "./tr";

export type Lang = "en" | "tr";
export const LANGS: Array<{ id: Lang; label: string; name: string }> = [
  { id: "en", label: "EN", name: "English" },
  { id: "tr", label: "TR", name: "Türkçe" },
];
const STORAGE_KEY = "risklens.lang";

let current: Lang = "en";
const listeners = new Set<() => void>();

export function getLang(): Lang {
  return current;
}

/** Switch the interface language (also the number format and the page's `lang` attribute). */
export function setLang(lang: Lang): void {
  current = lang;
  setFormatLocale(lang === "tr" ? "tr-TR" : "en-US");
  if (typeof document !== "undefined") document.documentElement.lang = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Storage blocked (private window): the choice lasts for this visit only.
  }
  listeners.forEach((l) => l());
}

/** Pick the starting language: the saved choice, else Turkish for a Turkish browser, else English. */
export function initLang(): void {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    saved = null;
  }
  const browser = typeof navigator !== "undefined" ? navigator.language : "";
  setLang(saved === "tr" || saved === "en" ? saved : /^tr\b/i.test(browser) ? "tr" : "en");
}

/** Translate an English source string; `{name}` placeholders are filled from `vars`. */
export function t(text: string, vars?: Record<string, string | number>): string {
  const base = current === "tr" ? (TR[text] ?? text) : text;
  if (!vars) return base;
  return base.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Plural helper: picks `one` for 1, else `other` (Turkish nouns do not change after a number). */
export function tp(n: number, one: string, other: string, vars?: Record<string, string | number>): string {
  return t(n === 1 ? one : other, { n, ...vars });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-render on a language change. Use it in the app shell; children re-render with it. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang);
}
