// @vitest-environment node
import { describe, expect, it } from "vitest";
import { isPositiveSemiDefinite } from "./linalg";

describe("isPositiveSemiDefinite", () => {
  it("accepts identity, ordinary and perfect correlation", () => {
    expect(isPositiveSemiDefinite([[1]])).toBe(true);
    expect(isPositiveSemiDefinite([[1, 0.3], [0.3, 1]])).toBe(true);
    expect(isPositiveSemiDefinite([[1, 1], [1, 1]])).toBe(true);
  });

  it("rejects an inconsistent correlation matrix", () => {
    expect(isPositiveSemiDefinite([[1, 0.9, -0.9], [0.9, 1, 0.9], [-0.9, 0.9, 1]])).toBe(false);
  });
});
