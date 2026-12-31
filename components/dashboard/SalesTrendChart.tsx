"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartDataTable, chartLabel } from "@/components/charts/ChartDataTable";
import { BLANK_MARK, formatCurrency } from "@/lib/formatters";

interface SalesTrendChartProps {
  data: Array<{ date: string; totalSales: number }>;
}

// X-axis ticks span a multi-month window, so month + year ("Jul 2025") keeps
// the year visible without the clutter of a day on every tick.
export function formatAxisDate(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00Z");
  return d.toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

// The axis ticks abbreviate to month + year, so the tooltip carries the full
// date including the day to pin down the exact point under the cursor.
export function formatTooltipDate(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00Z");
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

// The chart draws one line over the whole window, so its name is the span
// of years the plotted dates cover ("2024 to 2026", or "2025" for one
// year), read from the data so it stays true as the live window grows.
export function seriesLabelFor(data: Array<{ date: string }>): string {
  if (data.length === 0) return "Daily sales";
  let first = data[0].date;
  let last = data[0].date;
  for (const row of data) {
    if (row.date < first) first = row.date;
    if (row.date > last) last = row.date;
  }
  const firstYear = first.slice(0, 4);
  const lastYear = last.slice(0, 4);
  return firstYear === lastYear ? firstYear : `${firstYear} to ${lastYear}`;
}

function formatTickValue(value: number): string {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}K`;
  return `$${value.toFixed(0)}`;
}

function formatTooltipValue(value: number | null): string {
  if (value === null) return BLANK_MARK;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export function SalesTrendChart({ data }: SalesTrendChartProps) {
  const tickInterval = Math.floor(data.length / 6) || 1;
  const ticks = data
    .filter((_, i) => i % tickInterval === 0)
    .map((d) => d.date);
  const seriesName = seriesLabelFor(data);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Daily Sales Trend</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-72 w-full" role="img" aria-label={chartLabel("Daily sales trend")}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 5, right: 12, left: 12, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis
                dataKey="date"
                ticks={ticks}
                tickFormatter={formatAxisDate}
                className="text-xs"
                stroke="hsl(var(--muted-foreground))"
              />
              <YAxis
                tickFormatter={formatTickValue}
                className="text-xs"
                stroke="hsl(var(--muted-foreground))"
                width={60}
              />
              <Tooltip
                formatter={(value, name) => [
                  formatTooltipValue(value as number | null),
                  name as string,
                ]}
                labelFormatter={formatTooltipDate}
                contentStyle={{
                  backgroundColor: "hsl(var(--popover))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "0.375rem",
                  fontSize: "0.875rem",
                }}
              />
              <Line
                type="monotone"
                dataKey="totalSales"
                name={seriesName}
                stroke="var(--brand-kelp-green)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, fill: "var(--brand-kelp-green)" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <ChartDataTable
          caption="Daily sales, chain total"
          columns={[{ header: "Date" }, { header: "Sales", numeric: true }]}
          rows={data.map((d) => ({ key: d.date, cells: [formatTooltipDate(d.date), formatCurrency(d.totalSales)] }))}
        />
      </CardContent>
    </Card>
  );
}
