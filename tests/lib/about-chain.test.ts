import { describe, it, expect } from "vitest";
import { describeChain, summarizeChain, SNAPSHOT_CHAIN } from "@/lib/about/chain";
import stores from "@/fixtures/api-snapshots/summary/stores.json";

const window = { start: "2024-01-01", end: "2025-12-31" };
const store = (open_date: string) => ({ open_date });

describe("summarizeChain", () => {
  it("counts the stores trading on the first day and the openings in each year after", () => {
    const s = summarizeChain(
      [store("2009-04-15"), store("2023-12-31"), store("2024-01-01"), store("2024-04-22"), store("2025-03-24"), store("2025-09-15")],
      window,
    );
    expect(s).toEqual({
      total: 6,
      atStart: 3,
      openings: [
        { year: 2024, count: 1 },
        { year: 2025, count: 2 },
      ],
      start: "2024-01-01",
      end: "2025-12-31",
    });
  });

  it("has no openings when every store traded from the start", () => {
    expect(summarizeChain([store("2010-01-01")], window).openings).toEqual([]);
  });
});

describe("describeChain", () => {
  it("states the counts in words a reader can check against the store list", () => {
    const s = summarizeChain([store("2010-01-01"), store("2010-01-01"), store("2024-04-22"), store("2025-03-24")], window);
    expect(describeChain(s)).toBe(
      "4 stores open by 2025-12-31: 2 trading on 2024-01-01, then 1 opened in 2024 and 1 in 2025.",
    );
  });

  it("names a single opening year, and stops after the first day when there are none", () => {
    expect(describeChain(summarizeChain([store("2010-01-01"), store("2024-04-22")], window))).toBe(
      "2 stores open by 2025-12-31: 1 trading on 2024-01-01, then 1 opened in 2024.",
    );
    expect(describeChain(summarizeChain([store("2010-01-01")], window))).toBe(
      "1 store open by 2025-12-31: 1 trading on 2024-01-01.",
    );
  });

  it("reads the offline copy's chain from the snapshots", () => {
    expect(SNAPSHOT_CHAIN.total).toBe(stores.stores.length);
    expect(SNAPSHOT_CHAIN.atStart + SNAPSHOT_CHAIN.openings.reduce((n, o) => n + o.count, 0)).toBe(
      SNAPSHOT_CHAIN.total,
    );
  });
});
