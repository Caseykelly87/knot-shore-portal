import { describe, it, expect } from "vitest";
import { shapeDashboardSummary } from "@/lib/dashboard-data";
import { dashboardSummary } from "../support/summary-samples";

/**
 * The dashboard shows the API's figures; the one thing the portal adds
 * is the change between the API's periods. These pin how that change
 * behaves at the edges the data reaches: a period the data does not
 * cover, a period with no labor values, and a window with no data.
 */

const { freshness: _f, served_from: _s, ...body } = dashboardSummary;

describe("shapeDashboardSummary: period deltas", () => {
  it("puts the recent quarter against the quarter before and the same quarter a year earlier", () => {
    const { kpiDeltas } = shapeDashboardSummary(body);
    expect(kpiDeltas.totalSales).toEqual({ recent: 300, pop: 200, yoy: 250, popDelta: 0.5, yoyDelta: 0.2 });
    expect(kpiDeltas.totalTransactions.popDelta).toBe(0.5);
    expect(kpiDeltas.activeExceptions).toMatchObject({ recent: 2, pop: 4, popDelta: -0.5 });
  });

  it("has no change against a period with zero flags, rather than an infinite one", () => {
    // The year-earlier quarter has 0 exceptions: 2 against 0 is not a percentage.
    expect(shapeDashboardSummary(body).kpiDeltas.activeExceptions.yoyDelta).toBeNull();
  });

  it("keeps a period with no labor values unknown, with no change against it", () => {
    // The year-earlier quarter's avg_labor_cost_pct is null in the sample.
    const labor = shapeDashboardSummary(body).kpiDeltas.avgLaborCostPct;
    expect(labor.yoy).toBeNull();
    expect(labor.yoyDelta).toBeNull();
    expect(labor.popDelta).toBeCloseTo(-0.5, 10);
  });

  it("keeps a missing recent labor average unknown, with no change from it", () => {
    const periods = { ...body.periods!, recent: { ...body.periods!.recent, avg_labor_cost_pct: null } };
    const labor = shapeDashboardSummary({ ...body, periods }).kpiDeltas.avgLaborCostPct;
    expect(labor.recent).toBeNull();
    expect(labor.popDelta).toBeNull();
    expect(labor.yoyDelta).toBeNull();
  });

  it("has no comparison when the data does not reach back a quarter or a year", () => {
    const periods = { ...body.periods!, pop: null, yoy: null };
    const { kpiDeltas, periods: shaped } = shapeDashboardSummary({ ...body, periods });
    for (const kpi of Object.values(kpiDeltas)) {
      expect(kpi.pop).toBeNull();
      expect(kpi.yoy).toBeNull();
      expect(kpi.popDelta).toBeNull();
      expect(kpi.yoyDelta).toBeNull();
    }
    expect(shaped).toEqual({ recent: { start: "2026-01-01", end: "2026-03-31" }, pop: null, yoy: null });
  });

  it("shows no deltas and no periods when the API sends none", () => {
    const view = shapeDashboardSummary({ ...body, periods: null });
    expect(view.periods).toBeNull();
    for (const kpi of Object.values(view.kpiDeltas)) {
      expect(kpi).toEqual({ recent: null, pop: null, yoy: null, popDelta: null, yoyDelta: null });
    }
  });
});

describe("shapeDashboardSummary: totals and window", () => {
  it("takes the totals, trend, top stores and trade areas as the API sends them", () => {
    const view = shapeDashboardSummary(body);
    expect(view.totalSales).toBe(1000.5);
    expect(view.activeExceptions).toBe(3);
    expect(view.topStores[0]).toEqual({ storeId: "2", storeName: "Knot Shore - Chesterfield", totalSales: 600.25 });
    expect(view.tradeAreaSummaries.map((t) => [t.tradeArea, t.storeCount])).toEqual([
      ["suburban-family", 1],
      ["urban-dense", 1],
    ]);
    expect([view.windowStartDate, view.windowEndDate]).toEqual(["2024-01-01", "2026-03-31"]);
  });

  it("keeps a window-wide labor average the API could not compute unknown, not 0", () => {
    const totals = { ...body.totals, avg_labor_cost_pct: null };
    expect(shapeDashboardSummary({ ...body, totals }).avgLaborCostPct).toBeNull();
  });

  it("has no window dates for an empty database", () => {
    const view = shapeDashboardSummary({ ...body, window: null });
    expect(view.windowStartDate).toBeNull();
    expect(view.windowEndDate).toBeNull();
  });
});
