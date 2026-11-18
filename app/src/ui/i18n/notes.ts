// Translates the notes the simulation layer writes into RunResult.warnings. The simulation keeps
// English text (part of its contract and its tests); the interface translates it when it shows it.
// Exact sentences go through t(); sentences with values are matched by the patterns below, and the
// numbers they carry are re-formatted for the interface language. Unknown notes stay in English.
import { formatPct } from "../lib/format";
import { getLang, t } from "./index";

/** "2.4%" -> "%2,4" in Turkish; anything else unchanged. */
function pct(raw: string): string {
  const m = /^(-?\d+(?:\.\d+)?)%$/.exec(raw);
  if (!m) return raw;
  const digits = m[1]!.includes(".") ? m[1]!.split(".")[1]!.length : 0;
  return formatPct(Number(m[1]) / 100, digits);
}

const num = (raw: string) => (getLang() === "tr" ? raw.replace(".", ",") : raw);

type Rule = [RegExp, (m: RegExpExecArray) => string];

const RULES: Rule[] = [
  [
    /^Historical replay was not run: (.+) covers (\d+) years \((\d+) months\), shorter than the (\d+)-year horizon\.$/,
    (m) => t("Historical replay was not run: {data} covers {years} years ({months} months), shorter than the {horizon}-year horizon.", { data: t(m[1]!), years: m[2]!, months: m[3]!, horizon: m[4]! }),
  ],
  [
    /^Historical replay: (\d+) overlapping (\d+)-year windows of (.+), one per start month\. Neighbouring windows share almost all their months, so the shares are a stress test of past sequences, not probabilities, and have no confidence intervals\.$/,
    (m) => t("Historical replay: {n} overlapping {years}-year windows of {data}, one per start month. Neighbouring windows share almost all their months, so the shares are a stress test of past sequences, not probabilities, and have no confidence intervals.", { n: m[1]!, years: m[2]!, data: t(m[3]!) }),
  ],
  [
    /^Lognormal parameters are estimated from (.+) \((\S+) to (\S+)\); past averages are uncertain and are not covered by the intervals\.$/,
    (m) => t("Lognormal parameters are estimated from {data} ({start} to {end}); past averages are uncertain and are not covered by the intervals.", { data: t(m[1]!), start: m[2]!, end: m[3]! }),
  ],
  [
    /^Lognormal model: inflation is taken out at the data's average rate \((\S+) a year\), not month by month, so the link between inflation and returns is not modelled\.$/,
    (m) => t("Lognormal model: inflation is taken out at the data's average rate ({pct} a year), not month by month, so the link between inflation and returns is not modelled.", { pct: pct(m[1]!) }),
  ],
  [
    /^No inflation rate was given; (\S+) a year is assumed for real values\.$/,
    (m) => t("No inflation rate was given; {pct} a year is assumed for real values.", { pct: pct(m[1]!) }),
  ],
  [
    /^(.+) has no inflation series; a constant (\S+) a year is used to deflate returns\.$/,
    (m) => t("{data} has no inflation series; a constant {pct} a year is used to deflate returns.", { data: t(m[1]!), pct: pct(m[2]!) }),
  ],
  [
    /^Bootstrap mean block length: ([\d.]+) months \(automatic: Politis & White 2004 with the Patton, Politis & White 2009 correction\)\.$/,
    (m) => t("Bootstrap mean block length: {months} months (automatic: Politis & White 2004 with the Patton, Politis & White 2009 correction).", { months: num(m[1]!) }),
  ],
  [
    /^Bootstrap mean block length: ([\d.]+) months \(fixed fallback; automatic selection failed for this data\)\.$/,
    (m) => t("Bootstrap mean block length: {months} months (fixed fallback; automatic selection failed for this data).", { months: num(m[1]!) }),
  ],
  [/^Bootstrap mean block length: ([\d.]+) months \(fixed\)\.$/, (m) => t("Bootstrap mean block length: {months} months (fixed).", { months: num(m[1]!) })],
];

/** Show one simulation or data note in the interface language. */
export function tNote(text: string): string {
  if (getLang() === "en") return text;
  for (const [re, fn] of RULES) {
    const m = re.exec(text);
    if (m) return fn(m);
  }
  // "<series label>: <caveat>" from the data's own caveats.
  const i = text.indexOf(": ");
  if (i > 0) {
    const label = text.slice(0, i), rest = text.slice(i + 2);
    const tl = t(label), tr = t(rest);
    if (tl !== label || tr !== rest) return `${tl}: ${tr}`;
  }
  return t(text);
}

/** Source strings the patterns can produce (for the dictionary completeness test). */
export const NOTE_KEYS = [
  "Historical replay was not run: {data} covers {years} years ({months} months), shorter than the {horizon}-year horizon.",
  "Historical replay: {n} overlapping {years}-year windows of {data}, one per start month. Neighbouring windows share almost all their months, so the shares are a stress test of past sequences, not probabilities, and have no confidence intervals.",
  "Lognormal parameters are estimated from {data} ({start} to {end}); past averages are uncertain and are not covered by the intervals.",
  "Lognormal model: inflation is taken out at the data's average rate ({pct} a year), not month by month, so the link between inflation and returns is not modelled.",
  "No inflation rate was given; {pct} a year is assumed for real values.",
  "{data} has no inflation series; a constant {pct} a year is used to deflate returns.",
  "Bootstrap mean block length: {months} months (automatic: Politis & White 2004 with the Patton, Politis & White 2009 correction).",
  "Bootstrap mean block length: {months} months (fixed fallback; automatic selection failed for this data).",
  "Bootstrap mean block length: {months} months (fixed).",
];
