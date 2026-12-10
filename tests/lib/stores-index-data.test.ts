import { describe, it, expect } from "vitest";
import { shapeStoresSummary } from "@/lib/stores-index-data";
import { storesSummary } from "../support/summary-samples";

const { freshness: _f, served_from: _s, ...body } = storesSummary;

describe("shapeStoresSummary", () => {
  it("lists the stores by id whatever order the API sends them in", () => {
    const reversed = { ...body, stores: [...body.stores].reverse() };
    expect(shapeStoresSummary(reversed).map((e) => e.storeId)).toEqual([1, 2]);
  });

  it("keeps each store's place, opening date, figures and severity split", () => {
    const [kirkwood] = shapeStoresSummary(body);
    expect(kirkwood).toEqual({
      storeId: 1,
      storeName: "Knot Shore - Kirkwood",
      tradeAreaProfile: "suburban-family",
      street: "Manchester Rd",
      subdivision: "Kirkwood",
      city: "Kirkwood",
      region: "St. Louis County West",
      openDate: "2010-01-01",
      totalSales: 400.25,
      totalTransactions: 15,
      exceptionCount: 1,
      severityCounts: { info: 1, warning: 0, critical: 0 },
    });
  });

  it("turns place fields an older API leaves out into null, so the table shows them as blank", () => {
    const store = { ...body.stores[0] } as Record<string, unknown>;
    delete store.street;
    delete store.subdivision;
    delete store.city;
    delete store.region;
    const [entry] = shapeStoresSummary({ ...body, stores: [store as (typeof body.stores)[number]] });
    expect([entry.street, entry.subdivision, entry.city, entry.region]).toEqual([null, null, null, null]);
  });

});
