// Number and money formatting. Currency is display only (ADR-017).

/**
 * Numbers are formatted in the language of the interface (en-US or tr-TR, set by setLang), so a
 * figure inside a sentence reads naturally ("41.2%" in English, "%41,2" in Turkish). The currency
 * itself is the user's choice.
 */
let LOCALE: string | undefined = "en-US";
const moneyCache = new Map<string, Intl.NumberFormat>();

export function setFormatLocale(locale: string | undefined): void {
  LOCALE = locale;
  moneyCache.clear();
  pctCache.clear();
}

function moneyFormatter(currency: string, compact: boolean): Intl.NumberFormat {
  const key = `${currency}|${compact}`;
  let f = moneyCache.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat(LOCALE, {
        style: "currency",
        currency,
        maximumFractionDigits: compact ? 1 : 0,
        minimumFractionDigits: 0,
        notation: compact ? "compact" : "standard",
      });
    } catch {
      // Unknown currency code: fall back to a plain number with the code appended.
      f = new Intl.NumberFormat(LOCALE, {
        maximumFractionDigits: compact ? 1 : 0,
        notation: compact ? "compact" : "standard",
      });
    }
    moneyCache.set(key, f);
  }
  return f;
}

/** Normalises -0 so a zero never renders as "-€0". */
function clean(n: number): number {
  return Object.is(n, -0) || Math.abs(n) < 1e-9 ? 0 : n;
}

export function formatMoney(value: number, currency: string, compact = false): string {
  if (!Number.isFinite(value)) return "n/a";
  const f = moneyFormatter(currency, compact);
  const s = f.format(clean(value));
  return f.resolvedOptions().style === "currency" ? s : `${s} ${currency}`;
}

/** p is a share in 0..1. Uses fewer decimals for large values. */
const pctCache = new Map<number, Intl.NumberFormat>();
export function formatPct(p: number, digits?: number): string {
  if (!Number.isFinite(p)) return "n/a";
  const pct = clean(p * 100);
  const d = digits ?? (Math.abs(pct) >= 10 || pct === 0 ? 0 : 1);
  let f = pctCache.get(d);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, { style: "percent", minimumFractionDigits: d, maximumFractionDigits: d });
    pctCache.set(d, f);
  }
  return f.format(clean(p));
}

/** Percentage points between two shares, e.g. "0.3 pts". */
export function formatPts(p: number): string {
  return `${(p * 100).toFixed(1)} pts`;
}

/** A plain number with fixed decimals in the interface language ("1.5" / "1,5"). */
export function formatNumber(n: number, digits: number): string {
  return new Intl.NumberFormat(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
}

export function formatInt(n: number): string {
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 }).format(clean(n));
}

export function currencySymbol(currency: string): string {
  try {
    const parts = new Intl.NumberFormat(LOCALE, { style: "currency", currency }).formatToParts(0);
    return parts.find((p) => p.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
}

/** Parses a user-typed number. Accepts spaces, thin spaces, "_" and "," as thousands separators. */
export function parseNumber(raw: string): number | null {
  const s = raw.trim().replace(/[\s _]/g, "").replace(/,(?=\d{3}(\D|$))/g, "");
  if (s === "" || s === "-" || s === ".") return null;
  const normalised = s.replace(",", ".");
  if (!/^-?\d*\.?\d+$|^-?\d+\.?$/.test(normalised)) return null;
  const n = Number(normalised);
  return Number.isFinite(n) ? n : null;
}
