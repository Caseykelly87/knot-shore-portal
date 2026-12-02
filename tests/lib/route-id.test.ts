import { describe, it, expect } from "vitest";
import { parseRouteId } from "@/lib/route-id";

describe("parseRouteId", () => {
  it.each([
    ["1", 1],
    ["7", 7],
    ["10", 10],
    ["007", 7],
  ])("reads %s as %i", (raw, expected) => {
    expect(parseRouteId(raw)).toBe(expected);
  });

  it.each(["1abc", "abc", "1e3", "1.5", "-1", "+1", " 1", "1 ", "", "0x10", "١٢"])(
    "rejects %j",
    (raw) => {
      expect(parseRouteId(raw)).toBeNull();
    },
  );

  it("rejects a value past the safe integer range", () => {
    expect(parseRouteId("9".repeat(30))).toBeNull();
  });
});
