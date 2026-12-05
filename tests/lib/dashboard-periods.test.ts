import { describe, it, expect } from "vitest";
import { computeDelta } from "@/lib/dashboard-periods";

describe("computeDelta", () => {
  it("returns the proportional change from baseline to recent", () => {
    expect(computeDelta(110, 100)).toBeCloseTo(0.1, 5);
    expect(computeDelta(80, 100)).toBeCloseTo(-0.2, 5);
  });

  it("returns null when baseline is missing or zero", () => {
    expect(computeDelta(100, null)).toBeNull();
    expect(computeDelta(100, 0)).toBeNull();
  });

  it("returns zero when recent equals baseline", () => {
    expect(computeDelta(100, 100)).toBe(0);
  });
});
