"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ruleLabel } from "@/lib/rule-catalog";
import { formatCount } from "@/lib/formatters";
import { SEVERITIES, hasFilters, type ExceptionsQuery } from "@/lib/exceptions-query";

interface FilterSidebarProps {
  query: ExceptionsQuery;
  ruleOptions: string[];
  storeOptions: Array<{ id: number; name: string }>;
  /** Flags that match the filters. */
  matching: number;
  /** Flags in the window. */
  windowTotal: number;
  onChange: (updates: Partial<Omit<ExceptionsQuery, "page">>) => void;
  onClear: () => void;
}

const SEVERITY_BADGE_STYLES: Record<string, string> = {
  critical:
    "bg-severity-critical/10 text-severity-critical-strong hover:bg-severity-critical/20 border-severity-critical/30",
  warning:
    "bg-severity-warning/15 text-severity-warning-strong hover:bg-severity-warning/25 border-severity-warning/40",
  info: "bg-severity-info/15 text-severity-info-strong hover:bg-severity-info/25 border-severity-info/40",
};

/**
 * The filter controls. Each change moves the URL (through onChange); the
 * server renders the matching flags. Severity is one level at a time,
 * as the API filters it: choosing the active level again clears it.
 */
export function FilterSidebar({
  query,
  ruleOptions,
  storeOptions,
  matching,
  windowTotal,
  onChange,
  onClear,
}: FilterSidebarProps) {
  const hasActiveFilters = hasFilters(query);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Filters</CardTitle>
          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={onClear} className="h-auto p-1 text-xs">
              Clear
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground" data-testid="exceptions-matching">
          {hasActiveFilters
            ? `${formatCount(matching)} of ${formatCount(windowTotal)} exceptions`
            : `${formatCount(windowTotal)} exceptions`}
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <p id="filter-dates" className="text-sm font-medium">Date range</p>
          <div role="group" aria-labelledby="filter-dates" className="space-y-2">
            <Input
              type="date"
              aria-label="From date"
              value={query.dateFrom ?? ""}
              onChange={(e) => onChange({ dateFrom: e.target.value || undefined })}
              className="text-xs"
            />
            <Input
              type="date"
              aria-label="To date"
              value={query.dateTo ?? ""}
              onChange={(e) => onChange({ dateTo: e.target.value || undefined })}
              className="text-xs"
            />
          </div>
        </div>

        <div className="space-y-2">
          <p id="filter-severity" className="text-sm font-medium">Severity</p>
          <div role="group" aria-labelledby="filter-severity" className="flex flex-wrap gap-2">
            {SEVERITIES.map((severity) => {
              const isActive = query.severity === severity;
              return (
                <button
                  key={severity}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onChange({ severity: isActive ? undefined : severity })}
                  className={cn(
                    "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    // A level not chosen keeps full-contrast text; the
                    // severity colour marks the chosen one (aria-pressed says it too).
                    isActive
                      ? (SEVERITY_BADGE_STYLES[severity] ?? "bg-muted text-foreground border-border")
                      : "bg-card text-muted-foreground border-border hover:bg-muted hover:text-foreground",
                  )}
                >
                  {severity}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <p id="filter-store" className="text-sm font-medium">Store</p>
          <Select
            value={query.storeId !== undefined ? String(query.storeId) : "all"}
            onValueChange={(value) => {
              if (value === null || value === "all") {
                onChange({ storeId: undefined });
              } else {
                onChange({ storeId: parseInt(value, 10) });
              }
            }}
          >
            <SelectTrigger id="filter-store-value" aria-labelledby="filter-store filter-store-value" className="w-full text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All stores</SelectItem>
              {storeOptions.map((store) => (
                <SelectItem key={store.id} value={String(store.id)}>
                  {store.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <p id="filter-rule" className="text-sm font-medium">Rule</p>
          <Select
            value={query.ruleId ?? "all"}
            onValueChange={(value) => {
              if (value === null || value === "all") {
                onChange({ ruleId: undefined });
              } else {
                onChange({ ruleId: value });
              }
            }}
          >
            <SelectTrigger id="filter-rule-value" aria-labelledby="filter-rule filter-rule-value" className="w-full text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All rules</SelectItem>
              {ruleOptions.map((rule) => (
                <SelectItem key={rule} value={rule}>
                  {ruleLabel(rule)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardContent>
    </Card>
  );
}
