// License status and caveats of bundled data series (SnapshotAsset.licenseStatus / caveats).
// "development-only" must be visible wherever the data is chosen or used (docs/data_sources.md §7).
import type { RunResult, Snapshot } from "../../contracts/types";
import { Notice } from "./common";
import { formatNumber } from "../lib/format";
import { t } from "../i18n";

/** Assets of a snapshot whose license is development-only. */
export function devOnlyAssets(s: Snapshot): string[] {
  return s.assets.filter((a) => a.licenseStatus === "development-only").map((a) => a.label);
}

/** A prominent notice listing development-only series, or nothing when all are cleared/unrecorded. */
export function DevOnlyNotice({ snapshot }: { snapshot: Snapshot }) {
  const dev = devOnlyAssets(snapshot);
  if (dev.length === 0) return null;
  return (
    <div data-testid="dev-only-notice">
      <Notice kind="warn">
        <p>
          <strong>{t("Development-only data.")}</strong>{" "}
          {t(
            dev.length === 1
              ? "{assets}: the license allows development and testing, not a commercial release. Treat results from this series as a demonstration."
              : "{assets}: the license allows development and testing, not a commercial release. Treat results from these series as a demonstration.",
            { assets: dev.map((d) => t(d)).join(", ") },
          )}
        </p>
      </Notice>
    </div>
  );
}

/** Per-asset license label for lists. */
export function licenseLabel(status: Snapshot["assets"][number]["licenseStatus"]): string {
  if (status === "development-only") return t("development-only");
  if (status === "cleared") return t("cleared for release");
  return t("release status not recorded");
}

/** Every caveat of every asset, attributed, as a list. */
export function CaveatList({ snapshot }: { snapshot: Snapshot }) {
  const items = snapshot.assets.flatMap((a) => (a.caveats ?? []).map((c) => ({ key: `${a.id}:${c}`, label: a.label, text: c })));
  if (items.length === 0) return null;
  return (
    <div className="caveats" data-testid="caveats">
      <p className="caveats-title">{t("Limits of this data")}</p>
      <ul>
        {items.map((i) => (
          <li key={i.key}>
            <strong>{t(i.label)}:</strong> {t(i.text)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "About 14 months on average, chosen from the data" for the assumptions card. */
export function blockLengthText(b: NonNullable<RunResult["bootstrapBlockLength"]>): string {
  const months = Math.round(b.months * 10) / 10;
  const how =
    b.method === "automatic"
      ? t("chosen automatically from the data (Politis and White method, as corrected in 2009)")
      : b.method === "fallback"
        ? t("a fallback value, because the data were too short or too irregular for the automatic choice")
        : t("a fixed value");
  return t("Blocks of about {months} consecutive months on average, {how}. Longer blocks keep more of the real month-to-month patterns.", { months: formatNumber(months, Number.isInteger(months) ? 0 : 1), how });
}
