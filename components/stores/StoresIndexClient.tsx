"use client";

import Link from "next/link";
import { ChevronDown, ChevronUp, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCount, formatCurrency } from "@/lib/formatters";
import { profileStyle } from "@/lib/profiles";
import {
  defaultDirection,
  filterStores,
  sortStores,
  storeFilterOptions,
  type StoreSortField,
  type StoresFilters,
} from "@/lib/stores-filters";
import { useStoresFilters } from "@/lib/use-stores-filters";
import type { StoresIndexEntry } from "@/lib/stores-index-data";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatOpenDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}

interface Column {
  field: StoreSortField | null;
  label: string;
  numeric?: boolean;
}

const COLUMNS: Column[] = [
  { field: "storeName", label: "Store" },
  { field: null, label: "Street" },
  { field: null, label: "Area" },
  { field: "city", label: "City" },
  { field: "region", label: "Region" },
  { field: "profile", label: "Profile" },
  { field: "openDate", label: "Opened" },
  { field: "totalSales", label: "Sales", numeric: true },
  { field: "totalTransactions", label: "Transactions", numeric: true },
  { field: "exceptionCount", label: "Exceptions", numeric: true },
];

interface StoresIndexViewProps {
  entries: StoresIndexEntry[];
  filters: StoresFilters;
  onChange?: (updates: Partial<StoresFilters>) => void;
  onClear?: () => void;
  hasActiveFilters?: boolean;
}

/**
 * The store table for given filters. Rendered by StoresIndexClient with the
 * filters from the URL, and on its own with the default filters as the
 * server-rendered fallback, so the list is in the page's HTML before the
 * URL is read in the browser.
 */
export function StoresIndexView({ entries, filters, onChange, onClear, hasActiveFilters = false }: StoresIndexViewProps) {
  const options = storeFilterOptions(entries);
  const rows = sortStores(filterStores(entries, filters), filters.sort, filters.dir);
  const disabled = onChange === undefined;

  const sortBy = (field: StoreSortField) => {
    if (!onChange) return;
    if (field === filters.sort) onChange({ dir: filters.dir === "asc" ? "desc" : "asc" });
    else onChange({ sort: field, dir: defaultDirection(field) });
  };

  const select = (
    key: "region" | "city" | "profile",
    label: string,
    allLabel: string,
    values: string[],
    text: (v: string) => string = (v) => v,
  ) => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <select
        aria-label={label}
        value={filters[key] ?? ""}
        disabled={disabled}
        onChange={(e) => onChange?.({ [key]: e.target.value || undefined })}
        className="h-9 min-w-[12rem] rounded-md border border-border bg-card px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-sea-glass"
      >
        <option value="">{allLabel}</option>
        {values.map((v) => (
          <option key={v} value={v}>
            {text(v)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        {select("region", "Region", "All regions", options.regions)}
        {select("city", "City", "All cities", options.cities)}
        {select("profile", "Profile", "All profiles", options.profiles, (p) => profileStyle(p).label)}
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={onClear}
            className="h-9 rounded-md border border-border px-3 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-sea-glass"
          >
            Clear filters
          </button>
        ) : null}
      </div>

      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        Showing {formatCount(rows.length)} of {formatCount(entries.length)} stores
      </p>

      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full text-sm">
          <caption className="sr-only">
            Stores, sorted by {COLUMNS.find((c) => c.field === filters.sort)?.label.toLowerCase()},{" "}
            {filters.dir === "asc" ? "ascending" : "descending"}
          </caption>
          <thead className="bg-muted/50">
            <tr>
              {COLUMNS.map((col) => {
                const active = col.field !== null && col.field === filters.sort;
                const ariaSort = active ? (filters.dir === "asc" ? "ascending" : "descending") : undefined;
                return (
                  <th
                    key={col.label}
                    scope="col"
                    aria-sort={ariaSort}
                    className={cn("px-3 py-2 font-medium text-left whitespace-nowrap", col.numeric && "text-right")}
                  >
                    {col.field === null ? (
                      col.label
                    ) : (
                      <button
                        type="button"
                        onClick={() => sortBy(col.field as StoreSortField)}
                        disabled={disabled}
                        className={cn(
                          "inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-sea-glass",
                          active ? "text-brand-deep-navy" : "text-muted-foreground",
                        )}
                      >
                        {col.label}
                        {active ? (
                          filters.dir === "asc" ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )
                        ) : (
                          <ChevronsUpDown className="h-3.5 w-3.5 opacity-40" aria-hidden="true" />
                        )}
                      </button>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const profile = profileStyle(s.tradeAreaProfile);
              return (
                <tr key={s.storeId} className="border-t border-border hover:bg-muted/30">
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Link
                      href={`/stores/${s.storeId}`}
                      className="font-medium text-brand-deep-navy underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-sea-glass rounded"
                    >
                      {s.storeName}
                    </Link>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{s.street ?? ""}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{s.subdivision ?? ""}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{s.city ?? ""}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{s.region ?? ""}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
                        profile.badge,
                      )}
                    >
                      {profile.label}
                    </span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">{formatOpenDate(s.openDate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(s.totalSales)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatCount(s.totalTransactions)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatCount(s.exceptionCount)}
                    {s.severityCounts.critical > 0 ? (
                      <span className="ml-1 text-xs text-severity-critical-strong">
                        ({formatCount(s.severityCounts.critical)} critical)
                      </span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            No store matches these filters.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** The store list with its filters and sort read from, and written to, the URL. */
export function StoresIndexClient({ entries }: { entries: StoresIndexEntry[] }) {
  const { filters, updateFilters, clearFilters, hasActiveFilters } = useStoresFilters();
  return (
    <StoresIndexView
      entries={entries}
      filters={filters}
      onChange={updateFilters}
      onClear={clearFilters}
      hasActiveFilters={hasActiveFilters}
    />
  );
}
