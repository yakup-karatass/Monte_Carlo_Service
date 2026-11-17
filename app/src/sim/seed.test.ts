// @vitest-environment node
import { describe, expect, it } from "vitest";
import { chooseSeed } from "./seed";

describe("chooseSeed", () => {
  it("keeps a given seed", () => {
    expect(chooseSeed("12345")).toBe("12345");
  });

  it("draws a random decimal u64 when none is given", () => {
    const a = chooseSeed(undefined);
    expect(a).toMatch(/^\d{1,20}$/);
    expect(BigInt(a) <= 18446744073709551615n).toBe(true);
    expect(chooseSeed(undefined)).not.toBe(a);
  });
});
