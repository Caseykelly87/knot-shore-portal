import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatCount } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { profileStyle } from "@/lib/profiles";
import type { TradeAreaSummary } from "@/lib/dashboard-data";

interface TradeAreaComparisonProps {
  summaries: TradeAreaSummary[];
}




export function TradeAreaComparison({ summaries }: TradeAreaComparisonProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Trade-Area Comparison</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {summaries.map((s) => {
            const { label, border: borderAccent, badge } = profileStyle(s.tradeArea);
            return (
              <div
                key={s.tradeArea}
                className={cn(
                  "rounded-md border border-border bg-card border-l-4 p-4 space-y-3",
                  borderAccent,
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
                      badge,
                    )}
                  >
                    {label}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatCount(s.storeCount)}{" "}
                    {s.storeCount === 1 ? "store" : "stores"}
                  </span>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">
                    Total Sales
                  </p>
                  <p className="font-sans text-xl font-semibold tabular-nums text-brand-deep-navy mt-0.5">
                    {formatCurrency(s.totalSales)}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground">Avg per Store</p>
                    <p className="font-medium tabular-nums text-brand-deep-navy">
                      {formatCurrency(s.avgSalesPerStore)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Exceptions</p>
                    <p className="font-medium tabular-nums text-brand-deep-navy">
                      {formatCount(s.totalExceptions)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
