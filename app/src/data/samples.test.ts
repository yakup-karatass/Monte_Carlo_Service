// @vitest-environment node
// Each sample in data-pipeline/samples/ behaves as its name says: ok_/valid_ parse cleanly,
// warn_ parse with warnings, invalid_ throw.
import { describe, expect, it } from "vitest";
import { createDataApi } from "./index";

const samples = import.meta.glob("../../../data-pipeline/samples/*.csv", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const api = createDataApi({ fetch: async () => new Response("", { status: 404 }) });

describe("sample CSV files", () => {
  it("are found", () => {
    expect(Object.keys(samples).length).toBeGreaterThanOrEqual(8);
  });

  for (const [path, text] of Object.entries(samples)) {
    const name = path.split("/").pop()!;
    it(name, async () => {
      if (name.startsWith("invalid_")) {
        await expect(api.parseReturnsCsv(text, name)).rejects.toThrow();
      } else {
        const { warnings } = await api.parseReturnsCsv(text, name);
        if (name.startsWith("warn_")) expect(warnings.length).toBeGreaterThan(0);
        if (name.startsWith("valid_")) expect(warnings).toEqual([]);
      }
    });
  }
});
