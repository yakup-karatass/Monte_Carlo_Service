// Global vitest setup. Some test files (sim, data, workers) opt into `@vitest-environment node`,
// so nothing here may assume a DOM.
import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { setFormatLocale } from "../lib/format";

// Deterministic number formatting regardless of the machine's locale.
setFormatLocale("en-US");

afterEach(async () => {
  if (typeof window === "undefined") return;
  const { cleanup } = await import("@testing-library/react");
  cleanup();
  window.location.hash = "";
});
