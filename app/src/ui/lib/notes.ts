// Which data note may sit above the fold (CORE-2): at most one, and only one that changes what
// the answer means. Everything else goes into "Notes on this data (N)" in the details area.
import type { RunRequest, RunResult, Snapshot } from "../../contracts/types";
import { PRESET_SOURCE_PREFIX } from "../wizard/draft";

export interface SplitNotes {
  /** The one meaning-changing note shown above the fold, or null. */
  top: string | null;
  /** All other notes, for the collapsed list. */
  notes: string[];
}

const DEMO_ENGINE = /^Demo engine:/;
const NOT_RUN = /was not run/;

/** Development-only data as one plain sentence (English source; render with tNote), or null when the run uses none. */
export function devOnlyNote(request: RunRequest, snapshot: Snapshot | null): string | null {
  if (request.data.kind === "snapshot" && snapshot) {
    const dev = snapshot.assets.filter((a) => a.licenseStatus === "development-only").map((a) => a.label);
    if (dev.length > 0)
      return `Demonstration with development-only data, non-commercial: ${dev.join(", ")} may be used for development and testing, not for a commercial release.`;
  }
  if (request.data.kind === "assumptions" && request.data.assets.some((a) => a.source?.startsWith(PRESET_SOURCE_PREFIX)))
    return "Demonstration with development-only data, non-commercial: the simple ranges are derived from US history that is cleared for development and testing, not for a commercial release.";
  return null;
}

export function splitNotes(result: RunResult | null, request: RunRequest, snapshot: Snapshot | null): SplitNotes {
  const warnings = result?.warnings ?? [];
  const dev = devOnlyNote(request, snapshot);
  const candidates = [...warnings.filter((w) => DEMO_ENGINE.test(w)), ...(dev ? [dev] : []), ...warnings.filter((w) => NOT_RUN.test(w))];
  const top = candidates[0] ?? null;
  const all = [...(dev ? [dev] : []), ...warnings];
  return { top, notes: [...new Set(all.filter((w) => w !== top))] };
}
