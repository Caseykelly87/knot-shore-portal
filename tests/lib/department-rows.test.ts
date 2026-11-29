import { describe, it, expect } from "vitest";

import departmentFixture from "@/fixtures/department-metrics.json";
import storeFixture from "@/fixtures/store-metrics.json";
import { dropExactDuplicateRows } from "@/lib/department-rows";
import { shapeDepartmentsIndexData } from "@/lib/departments-index-data";
import { shapeDepartmentData } from "@/lib/department-data";
import { shapeStoreData } from "@/lib/store-data";

/**
 * The sim injects duplicate_row anomalies: a department row repeated
 * with identical values on the same store-day. The ETL keeps them so
 * detection can be measured on them, and the API serves them. Summing
 * department rows without dropping them counts that department twice.
 */

const row = {
  date: "2024-02-03",
  store_id: 7,
  department_id: 3,
  net_sales: 6759.87,
  transactions: 201,
  units_sold: 540,
  gross_margin_pct: 0.31,
};

describe("dropExactDuplicateRows", () => {
  it("keeps one copy of a row repeated with identical values", () => {
    expect(dropExactDuplicateRows([row, { ...row }])).toEqual([row]);
  });

  it("keeps rows that share a key but differ in any value", () => {
    const other = { ...row, net_sales: 6759.88 };
    expect(dropExactDuplicateRows([row, other])).toEqual([row, other]);
  });

  it("brings the canonical department total back to the store total", () => {
    // After dropping the 29 duplicates, department net sales per
    // store-day equal the store-day total except on the injected
    // integrity breaches and the store-days missing a department.
    const deduped = dropExactDuplicateRows(departmentFixture.items);
    expect(departmentFixture.items.length - deduped.length).toBe(29);

    const deptByDay = new Map<string, number>();
    for (const r of deduped) {
      const k = `${r.date}|${r.store_id}`;
      deptByDay.set(k, (deptByDay.get(k) ?? 0) + r.net_sales);
    }
    const store7 = storeFixture.items.find(
      (r) => r.date === "2024-02-03" && r.store_id === 7,
    )!;
    expect(deptByDay.get("2024-02-03|7")).toBeCloseTo(store7.total_sales, 2);
  });
});

describe("department shapers drop exact duplicates before summing", () => {
  it("counts a duplicated row once in the departments index", () => {
    const { entries } = shapeDepartmentsIndexData({ total: 2, items: [row, { ...row }] });
    const dept = entries.find((e) => e.departmentId === 3)!;
    expect(dept.totalSales).toBeCloseTo(6759.87, 2);
    expect(dept.totalTransactions).toBe(201);
    expect(dept.totalUnitsSold).toBe(540);
  });

  it("counts a duplicated row once in the department drilldown", () => {
    const dimStores = [{ store_id: 7, store_name: "Knot Shore - Soulard", trade_area_profile: "urban-dense" }];
    const shaped = shapeDepartmentData(3, { total: 2, items: [row, { ...row }] }, dimStores);
    expect(shaped.totalSales).toBeCloseTo(6759.87, 2);
    expect(shaped.totalUnitsSold).toBe(540);
  });

  it("counts a duplicated row once in the store drilldown department mix", () => {
    const dated = { ...row, date: "2025-02-03" };
    const dimStores = [
      {
        store_id: 7,
        store_name: "Knot Shore - Soulard",
        address: "1 Main St",
        city: "St. Louis",
        zip: "63104",
        county_fips: "29510",
        trade_area_profile: "urban-dense",
        sqft: 30000,
        open_date: "2015-01-01",
        base_daily_revenue: 50000,
      },
    ];
    const metrics = {
      total: 1,
      items: [{ date: "2025-02-03", store_id: 7, total_sales: 6759.87, transaction_count: 201 }],
    };
    const shaped = shapeStoreData(
      7,
      dimStores,
      metrics,
      { total: 0, items: [] },
      { total: 2, items: [dated, { ...dated }] },
      { total: 0, items: [] },
    );
    expect(shaped.departmentMix).toHaveLength(1);
    expect(shaped.departmentMix[0].totalSales).toBeCloseTo(6759.87, 2);
    expect(shaped.departmentMix[0].revenueShare).toBe(1);
  });
});
