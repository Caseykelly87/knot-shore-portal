/**
 * Filters and sort of the store list, kept in the URL like the exceptions
 * page's filters so a filtered view can be shared and survives a reload.
 *
 *     /stores?region=St.+Louis+City&profile=value-market&sort=storeName
 *
 * Pure functions, importable from client and server code. Values a store
 * lacks (a chain without places has no city or region) never match a
 * filter and sort last.
 */

import type { StoresIndexEntry } from "@/lib/stores-index-data";

export type StoreSortField =
  | "storeName"
  | "city"
  | "region"
  | "profile"
  | "openDate"
  | "totalSales"
  | "totalTransactions"
  | "exceptionCount";

export type SortDirection = "asc" | "desc";

export interface StoresFilters {
  region?: string;
  city?: string;
  profile?: string;
  sort: StoreSortField;
  dir: SortDirection;
}

/** Text columns read A to Z first; figures and dates largest or newest first. */
const DEFAULT_DIRECTION: Record<StoreSortField, SortDirection> = {
  storeName: "asc",
  city: "asc",
  region: "asc",
  profile: "asc",
  openDate: "desc",
  totalSales: "desc",
  totalTransactions: "desc",
  exceptionCount: "desc",
};

export const DEFAULT_STORES_FILTERS: StoresFilters = { sort: "totalSales", dir: "desc" };

export function defaultDirection(field: StoreSortField): SortDirection {
  return DEFAULT_DIRECTION[field];
}

function isSortField(value: string | null): value is StoreSortField {
  return value !== null && Object.prototype.hasOwnProperty.call(DEFAULT_DIRECTION, value);
}

export function readStoresFilters(params: URLSearchParams): StoresFilters {
  const sortParam = params.get("sort");
  const sort = isSortField(sortParam) ? sortParam : DEFAULT_STORES_FILTERS.sort;
  const dirParam = params.get("dir");
  const dir: SortDirection = dirParam === "asc" || dirParam === "desc" ? dirParam : defaultDirection(sort);
  const filters: StoresFilters = { sort, dir };
  for (const key of ["region", "city", "profile"] as const) {
    const value = params.get(key);
    if (value) filters[key] = value;
  }
  return filters;
}

/** The query string for the filters, without the parts that equal the default. */
export function storesFiltersQuery(filters: StoresFilters): string {
  const params = new URLSearchParams();
  for (const key of ["region", "city", "profile"] as const) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  if (filters.sort !== DEFAULT_STORES_FILTERS.sort) params.set("sort", filters.sort);
  if (filters.dir !== defaultDirection(filters.sort)) params.set("dir", filters.dir);
  return params.toString();
}

export function filterStores(entries: readonly StoresIndexEntry[], filters: StoresFilters): StoresIndexEntry[] {
  return entries.filter(
    (e) =>
      (!filters.region || e.region === filters.region) &&
      (!filters.city || e.city === filters.city) &&
      (!filters.profile || e.tradeAreaProfile === filters.profile),
  );
}

function sortValue(entry: StoresIndexEntry, field: StoreSortField): string | number | null {
  switch (field) {
    case "storeName":
      return entry.storeName;
    case "city":
      return entry.city;
    case "region":
      return entry.region;
    case "profile":
      return entry.tradeAreaProfile;
    case "openDate":
      return entry.openDate;
    case "totalSales":
      return entry.totalSales;
    case "totalTransactions":
      return entry.totalTransactions;
    case "exceptionCount":
      return entry.exceptionCount;
  }
}

export function sortStores(
  entries: readonly StoresIndexEntry[],
  field: StoreSortField,
  direction: SortDirection,
): StoresIndexEntry[] {
  const sign = direction === "asc" ? 1 : -1;
  return [...entries].sort((a, b) => {
    const va = sortValue(a, field);
    const vb = sortValue(b, field);
    if (va === null || vb === null) {
      if (va !== vb) return va === null ? 1 : -1;
      return a.storeId - b.storeId;
    }
    const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
    return cmp !== 0 ? sign * cmp : a.storeId - b.storeId;
  });
}

export interface StoreFilterOptions {
  regions: string[];
  cities: string[];
  profiles: string[];
}

function distinct(values: Array<string | null>): string[] {
  return Array.from(new Set(values.filter((v): v is string => Boolean(v)))).sort((a, b) => a.localeCompare(b));
}

/** The region, city and profile values in the data, each once, sorted. */
export function storeFilterOptions(entries: readonly StoresIndexEntry[]): StoreFilterOptions {
  return {
    regions: distinct(entries.map((e) => e.region)),
    cities: distinct(entries.map((e) => e.city)),
    profiles: distinct(entries.map((e) => e.tradeAreaProfile)),
  };
}
