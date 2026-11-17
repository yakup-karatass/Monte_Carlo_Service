// Reproducibility fingerprint (ADR-011):
// SHA-256 of the canonical JSON of {specVersion, engineVersion, seed, pathCount, data, inputs},
// where `inputs` is the RunRequest without seed, data and pathCount (those are listed separately)
// and `data` is the data reference (snapshot id, upload checksum, or the entered assumptions).
import type { RunRequest } from "../contracts/types";
import { SPEC_VERSION } from "./engineSpec";

/** JSON with object keys sorted recursively and undefined members dropped. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? "null" : canonicalJson(v))).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export async function runFingerprint(args: { request: RunRequest; seed: string; engineVersion: string }): Promise<string> {
  const { seed: _requestedSeed, data, pathCount, ...inputs } = args.request;
  const payload = canonicalJson({
    specVersion: SPEC_VERSION,
    engineVersion: args.engineVersion,
    seed: args.seed,
    pathCount,
    data,
    inputs,
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
