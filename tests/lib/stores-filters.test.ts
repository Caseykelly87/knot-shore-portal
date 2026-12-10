import { describe, it, expect } from "vitest";
import {
  DEFAULT_STORES_FILTERS,
  filterStores,
  readStoresFilters,
  sortStores,
  storeFilterOptions,
  storesFiltersQuery,
  type StoreSortField,
} from "@/lib/stores-filters";
import type { StoresIndexEntry } from "@/lib/stores-index-data";

function entry(over: Partial<StoresIndexEntry> & { storeId: number }): StoresIndexEntry {
  return {
    storeName: `Knot Shore - ${over.storeId}`,
    tradeAreaProfile: "suburban-family",
    street: "Main St",
    subdivision: null,
    city: "St. Louis",
    region: "St. Louis City",
    openDate: "2010-01-01",
    totalSales: 0,
    totalTransactions: 0,
    exceptionCount: 0,
    severityCounts: { info: 0, warning: 0, critical: 0 },
    ...over,
  };
}

const stores: StoresIndexEntry[] = [
  entry({ storeId: 1, storeName: "Knot Shore - Kirkwood", city: "Kirkwood", region: "St. Louis County West", totalSales: 100, totalTransactions: 50, exceptionCount: 5, openDate: "2009-04-15" }),
  entry({ storeId: 2, storeName: "Knot Shore - Soulard", city: "St. Louis", region: "St. Louis City", tradeAreaProfile: "urban-dense", totalSales: 300, totalTransactions: 20, exceptionCount: 1, openDate: "2024-04-22" }),
  entry({ storeId: 3, storeName: "Knot Shore - Arnold", city: "Arnold", region: "Jefferson County", tradeAreaProfile: "value-market", totalSales: 200, totalTransactions: 80, exceptionCount: 10, openDate: "2012-09-28" }),
  entry({ storeId: 4, storeName: "Knot Shore - The Hill", city: "St. Louis", region: "St. Louis City", tradeAreaProfile: "value-market", totalSales: 150, totalTransactions: 60, exceptionCount: 3, openDate: "2025-09-15" }),
];
const ids = (list: StoresIndexEntry[]) => list.map((s) => s.storeId);

describe("readStoresFilters", () => {
  it("defaults to every store, highest sales first", () => {
    expect(readStoresFilters(new URLSearchParams(""))).toEqual(DEFAULT_STORES_FILTERS);
    expect(DEFAULT_STORES_FILTERS).toEqual({ sort: "totalSales", dir: "desc" });
  });

  it("reads region, city, profile, sort and direction", () => {
    const f = readStoresFilters(
      new URLSearchParams("region=St.+Louis+City&city=St.+Louis&profile=value-market&sort=storeName&dir=desc"),
    );
    expect(f).toEqual({ region: "St. Louis City", city: "St. Louis", profile: "value-market", sort: "storeName", dir: "desc" });
  });

  it("treats empty values as no filter and an unknown sort as the default", () => {
    expect(readStoresFilters(new URLSearchParams("region=&city=&profile=&sort=bogus&dir=sideways"))).toEqual(
      DEFAULT_STORES_FILTERS,
    );
  });

  it("gives a known sort its own default direction when none is given", () => {
    expect(readStoresFilters(new URLSearchParams("sort=storeName"))).toEqual({ sort: "storeName", dir: "asc" });
    expect(readStoresFilters(new URLSearchParams("sort=exceptionCount"))).toEqual({ sort: "exceptionCount", dir: "desc" });
  });
});

describe("storesFiltersQuery", () => {
  it("writes only what differs from the default, so the plain list has a bare URL", () => {
    expect(storesFiltersQuery(DEFAULT_STORES_FILTERS)).toBe("");
    expect(storesFiltersQuery({ ...DEFAULT_STORES_FILTERS, region: "St. Louis City" })).toBe("region=St.+Louis+City");
    expect(storesFiltersQuery({ sort: "storeName", dir: "asc" })).toBe("sort=storeName");
    expect(storesFiltersQuery({ sort: "storeName", dir: "desc" })).toBe("sort=storeName&dir=desc");
  });

  it("round-trips through readStoresFilters", () => {
    const f = { region: "Jefferson County", city: "Arnold", profile: "value-market", sort: "openDate" as const, dir: "desc" as const };
    expect(readStoresFilters(new URLSearchParams(storesFiltersQuery(f)))).toEqual(f);
  });
});

describe("filterStores", () => {
  it("keeps the stores that match every filter given", () => {
    expect(ids(filterStores(stores, { ...DEFAULT_STORES_FILTERS, region: "St. Louis City" }))).toEqual([2, 4]);
    expect(ids(filterStores(stores, { ...DEFAULT_STORES_FILTERS, region: "St. Louis City", profile: "value-market" }))).toEqual([4]);
    expect(ids(filterStores(stores, { ...DEFAULT_STORES_FILTERS, city: "Kirkwood" }))).toEqual([1]);
    expect(ids(filterStores(stores, DEFAULT_STORES_FILTERS))).toEqual([1, 2, 3, 4]);
  });

  it("returns nothing for a value no store has, rather than ignoring it", () => {
    expect(filterStores(stores, { ...DEFAULT_STORES_FILTERS, city: "Nowhere" })).toEqual([]);
  });
});

describe("sortStores", () => {
  it.each<[StoreSortField, "asc" | "desc", number[]]>([
    ["totalSales", "desc", [2, 3, 4, 1]],
    ["totalSales", "asc", [1, 4, 3, 2]],
    ["totalTransactions", "desc", [3, 4, 1, 2]],
    ["exceptionCount", "desc", [3, 1, 4, 2]],
    ["storeName", "asc", [3, 1, 2, 4]],
    ["city", "asc", [3, 1, 2, 4]],
    ["region", "asc", [3, 2, 4, 1]],
    ["profile", "asc", [1, 2, 3, 4]],
    ["openDate", "asc", [1, 3, 2, 4]],
    ["openDate", "desc", [4, 2, 3, 1]],
  ])("sorts by %s %s, ties by store id", (field, dir, expected) => {
    expect(ids(sortStores(stores, field, dir))).toEqual(expected);
  });

  it("puts stores without a value last either way", () => {
    const withGap = [...stores, entry({ storeId: 5, city: null, region: null })];
    expect(ids(sortStores(withGap, "city", "asc")).at(-1)).toBe(5);
    expect(ids(sortStores(withGap, "city", "desc")).at(-1)).toBe(5);
  });

  it("does not change the input", () => {
    const before = ids(stores);
    sortStores(stores, "storeName", "asc");
    expect(ids(stores)).toEqual(before);
  });
});

describe("storeFilterOptions", () => {
  it("lists each region, city and profile in the data once, sorted", () => {
    expect(storeFilterOptions(stores)).toEqual({
      regions: ["Jefferson County", "St. Louis City", "St. Louis County West"],
      cities: ["Arnold", "Kirkwood", "St. Louis"],
      profiles: ["suburban-family", "urban-dense", "value-market"],
    });
  });

  it("leaves out missing values", () => {
    expect(storeFilterOptions([entry({ storeId: 9, city: null, region: null })]).cities).toEqual([]);
  });
});
