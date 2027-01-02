"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartDataTable, chartLabel } from "@/components/charts/ChartDataTable";
import { BLANK_MARK, formatCurrency } from "@/lib/formatters";

interface YearOverYearChartProps {
  data: Array<{
    monthDay: string;
    currentYearSales: number;
    priorYearSales: number | null;
  }>;
  currentYear: number;
  priorYear: number;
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

export function YearOverYearChart({ data, currentYear, priorYear }: YearOverYearChartProps) {
  // Show ~6 ticks across the plotted year for readability.
  const tickInterval = Math.max(1, Math.floor(data.length / 6));
  const ticks = data.filter((_, i) => i % tickInterval === 0).map((d) => d.monthDay);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Year-Over-Year Trend</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-72 w-full" role="img" aria-label={chartLabel("Year over year trend")}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 5, right: 12, left: 12, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis
                dataKey="monthDay"
                ticks={ticks}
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
                formatter={(value, name) => [formatTooltipValue(value as number | null), name as string]}
                contentStyle={{
                  backgroundColor: "hsl(var(--popover))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "0.375rem",
                  fontSize: "0.875rem",
                }}
              />
              <Legend wrapperStyle={{ fontSize: "0.875rem" }} />
              <Line
                type="monotone"
                dataKey="priorYearSales"
                name={String(priorYear)}
                // Grey and dashed: 6.4:1 on the card, and told apart from
                // the current year by its dashes as well as its colour.
                stroke="hsl(var(--muted-foreground))"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={false}
                activeDot={{ r: 4 }}
                connectNulls
              />
              <Line
                type="monotone"
                dataKey="currentYearSales"
                name={String(currentYear)}
                stroke="var(--brand-kelp-green)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, fill: "var(--brand-kelp-green)" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <ChartDataTable
          caption={`Daily sales at this store, ${currentYear} beside ${priorYear}`}
          columns={[{ header: "Day" }, { header: String(currentYear), numeric: true }, { header: String(priorYear), numeric: true }]}
          rows={data.map((d) => ({
            key: d.monthDay,
            cells: [d.monthDay, formatCurrency(d.currentYearSales), d.priorYearSales === null ? BLANK_MARK : formatCurrency(d.priorYearSales)],
          }))}
        />
      </CardContent>
    </Card>
  );
}
