"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartDataTable, chartLabel } from "@/components/charts/ChartDataTable";
import { formatCurrency } from "@/lib/formatters";

interface TopDepartmentsChartProps {
  data: Array<{
    departmentId: number;
    departmentName: string;
    totalSales: number;
  }>;
}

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

export function TopDepartmentsChart({ data }: TopDepartmentsChartProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Top Departments by Revenue</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-64 w-full" role="img" aria-label={chartLabel("Top departments by revenue")}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ top: 5, right: 12, left: 12, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" horizontal={false} />
              <XAxis
                type="number"
                tickFormatter={formatTickValue}
                className="text-xs"
                stroke="hsl(var(--muted-foreground))"
              />
              <YAxis
                type="category"
                dataKey="departmentName"
                width={140}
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
              <Bar dataKey="totalSales" fill="var(--brand-deep-navy)" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ChartDataTable
          caption="Top departments by revenue at this store"
          columns={[{ header: "Department" }, { header: "Sales", numeric: true }]}
          rows={data.map((d) => ({ key: String(d.departmentId), cells: [d.departmentName, formatCurrency(d.totalSales)] }))}
        />
      </CardContent>
    </Card>
  );
}
