"use client";

import { useRouter } from "next/navigation";
import {
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartDataTable, chartLabel } from "@/components/charts/ChartDataTable";
import { formatCurrency } from "@/lib/formatters";
import Link from "next/link";

interface TopStoresChartProps {
  data: Array<{ storeId: string; storeName: string; totalSales: number }>;
}

// Every bar reaches 3:1 against the white card (WCAG 1.4.11); the lightest,
// #6A988B, is 3.2:1. The three lightest shades used before (sea glass,
// #9CC1B8, #B9D3CC) were 2.6:1, 2.0:1 and 1.6:1.
export const BAR_PALETTE = [
  "var(--brand-deep-navy)",
  "#2C4356",
  "#3F5B73",
  "var(--brand-kelp-green)",
  "#4F7F72",
  "#52866A",
  "#5E8F82",
  "#6A988B",
];

function formatTickValue(value: number): string {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}K`;
  return `$${value.toFixed(0)}`;
}

function formatTooltipValue(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export function TopStoresChart({ data }: TopStoresChartProps) {
  const router = useRouter();

  const handleBarClick = (payload: { storeId?: string } | undefined) => {
    if (payload?.storeId) {
      router.push(`/stores/${payload.storeId}`);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Top Stores by Revenue</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-64 w-full" role="img" aria-label={chartLabel("Top stores by revenue")}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              layout="vertical"
              margin={{ top: 5, right: 12, left: 12, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" horizontal={false} />
              <XAxis
                type="number"
                tickFormatter={formatTickValue}
                className="text-xs"
                stroke="hsl(var(--muted-foreground))"
              />
              <YAxis
                type="category"
                dataKey="storeName"
                width={120}
                className="text-xs"
                stroke="hsl(var(--muted-foreground))"
              />
              <Tooltip
                formatter={(value: number) => [formatTooltipValue(value), "Total Sales"]}
                contentStyle={{
                  backgroundColor: "hsl(var(--popover))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "0.375rem",
                  fontSize: "0.875rem",
                }}
                cursor={{ fill: "hsl(var(--muted))" }}
              />
              <Bar
                dataKey="totalSales"
                radius={[0, 4, 4, 0]}
                onClick={handleBarClick}
                cursor="pointer"
              >
                {data.map((entry, index) => (
                  <Cell
                    key={entry.storeId}
                    fill={BAR_PALETTE[index % BAR_PALETTE.length]}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ChartDataTable
          caption="Top stores by revenue, each linked to its store page"
          columns={[{ header: "Store" }, { header: "Sales", numeric: true }]}
          rows={data.map((d) => ({
            key: d.storeId,
            cells: [
              <Link key="store" href={`/stores/${d.storeId}`} className="underline underline-offset-2 hover:text-brand-kelp-green">
                {d.storeName}
              </Link>,
              formatCurrency(d.totalSales),
            ],
          }))}
        />
      </CardContent>
    </Card>
  );
}
