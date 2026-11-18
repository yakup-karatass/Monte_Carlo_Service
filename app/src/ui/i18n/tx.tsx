import { Fragment, type ReactNode } from "react";
import { t } from "./index";

/**
 * Translate a sentence that contains elements (links, <code>, <strong>) or values, keeping it one
 * unit so each language can order its words freely:
 *   tx("See also the {link}, which checks the engine.", { link: <a href={href("validation")}>{t("Validation page")}</a> })
 */
export function tx(text: string, parts: Record<string, ReactNode>): ReactNode {
  const out: ReactNode[] = [];
  const re = /\{(\w+)\}/g;
  const translated = t(text);
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(translated))) {
    if (m.index > last) out.push(translated.slice(last, m.index));
    const key = m[1]!;
    out.push(<Fragment key={`${key}-${m.index}`}>{key in parts ? parts[key] : m[0]}</Fragment>);
    last = m.index + m[0].length;
  }
  if (last < translated.length) out.push(translated.slice(last));
  return out;
}
