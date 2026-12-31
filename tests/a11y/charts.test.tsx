import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, within, cleanup, fireEvent } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { axeViolations } from "./axe";
import { contrast, hex } from "./colors";

/**
 * Every chart is one labelled image with its numbers in a table under it,
 * the bars that open a store page have the same links in the table, and
 * the chart colours reach 3:1 on the white card. Recharts draws nothing in
 * jsdom (it needs a measured size), which leaves exactly the parts a
 * screen reader or a keyboard uses.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
// jsdom has no ResizeObserver; the chart's container needs one to mount.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

import { SalesTrendChart } from "@/components/dashboard/SalesTrendChart";
import { TopStoresChart, BAR_PALETTE } from "@/components/dashboard/TopStoresChart";
import { DepartmentByStoreChart } from "@/components/departments/DepartmentByStoreChart";
import { DepartmentTrendChart } from "@/components/departments/DepartmentTrendChart";
import { TopDepartmentsChart } from "@/components/store-drilldown/TopDepartmentsChart";
import { DepartmentMixChart } from "@/components/store-drilldown/DepartmentMixChart";
import { YearOverYearChart } from "@/components/store-drilldown/YearOverYearChart";
import config from "@/tailwind.config";

afterEach(cleanup);

const CHARTS: Array<[string, () => React.ReactElement, string[]]> = [
  ["Daily sales trend", () => <SalesTrendChart data={[{ date: "2026-12-01", totalSales: 1234 }]} />, ["Dec 1, 2026", "$1,234"]],
  ["Top stores by revenue", () => <TopStoresChart data={[{ storeId: "3", storeName: "Kirkwood", totalSales: 5000 }]} />, ["Kirkwood", "$5,000"]],
  [
    "Sales by store",
    () => <DepartmentByStoreChart data={[{ storeId: 4, storeName: "Soulard", tradeAreaProfile: "urban-dense", totalSales: 700 }]} />,
    ["Soulard", "urban-dense", "$700"],
  ],
  ["Daily sales trend", () => <DepartmentTrendChart data={[{ date: "2026-12-02", totalSales: 50 }]} />, ["Dec 2, 2026", "$50"]],
  ["Top departments by revenue", () => <TopDepartmentsChart data={[{ departmentId: 1, departmentName: "Produce", totalSales: 900 }]} />, ["Produce", "$900"]],
  [
    "Department mix",
    () => <DepartmentMixChart data={[{ departmentId: 1, departmentName: "Produce", totalSales: 900, revenueShare: 0.25 }]} />,
    ["Produce", "$900", "25.0%"],
  ],
  [
    "Year over year trend",
    () => (
      <YearOverYearChart
        data={[
          { monthDay: "Dec 1", currentYearSales: 100, priorYearSales: 90 },
          { monthDay: "Dec 2", currentYearSales: 110, priorYearSales: null },
        ]}
        currentYear={2026}
        priorYear={2025}
      />
    ),
    ["Dec 1", "$100", "$90", "Dec 2", "$110"],
  ],
];

describe.each(CHARTS)("%s chart", (title, chart, figures) => {
  it("is one labelled image with its numbers in a table under it, and passes axe-core", async () => {
    const { container } = render(<main>{chart()}</main>);
    const image = screen.getByRole("img");
    expect(image).toHaveAccessibleName(expect.stringContaining(`${title} chart`));
    fireEvent.click(screen.getByText("Show the numbers"));
    const table = within(screen.getByTestId("chart-data")).getByRole("table");
    for (const figure of figures) expect(table).toHaveTextContent(figure);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("bars that open a store page", () => {
  it("have the same links in their tables, so a keyboard reaches them", () => {
    render(
      <>
        <TopStoresChart data={[{ storeId: "3", storeName: "Kirkwood", totalSales: 5000 }]} />
        <DepartmentByStoreChart data={[{ storeId: 4, storeName: "Soulard", tradeAreaProfile: "urban-dense", totalSales: 700 }]} />
      </>,
    );
    expect(screen.getByRole("link", { name: "Kirkwood" })).toHaveAttribute("href", "/stores/3");
    expect(screen.getByRole("link", { name: "Soulard" })).toHaveAttribute("href", "/stores/4");
  });
});

describe("chart colours", () => {
  const brand = (config.theme!.extend!.colors as Record<string, Record<string, string>>).brand;
  const resolve = (c: string) => {
    const m = c.match(/^var\(--brand-([a-z-]+)\)$/);
    return hex(m ? brand[m[1]] : c);
  };
  const white = hex("#FFFFFF");

  it("every top-stores bar reaches 3:1 on the white card", () => {
    for (const c of BAR_PALETTE) expect(contrast(resolve(c), white), c).toBeGreaterThanOrEqual(3);
  });

  it("the prior-year line is not drawn in sea glass, which is 2.6:1", () => {
    const source = readFileSync(path.resolve(__dirname, "../../components/store-drilldown/YearOverYearChart.tsx"), "utf8");
    expect(source).not.toContain("--brand-sea-glass");
  });
});
