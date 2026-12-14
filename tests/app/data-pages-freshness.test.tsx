import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import type { ReactElement } from "react";

// The pages' charts and client widgets are not under test here; render
// them as nothing so the page shell and its freshness line remain.
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
const { nothing } = vi.hoisted(() => ({ nothing: () => null }));
vi.mock("@/components/dashboard/KPICardsRow", () => ({ KPICardsRow: nothing }));
vi.mock("@/components/dashboard/SalesTrendChart", () => ({ SalesTrendChart: nothing }));
vi.mock("@/components/dashboard/TopStoresChart", () => ({ TopStoresChart: nothing }));
vi.mock("@/components/dashboard/ExceptionSeverityCard", () => ({ ExceptionSeverityCard: nothing }));
vi.mock("@/components/dashboard/TradeAreaComparison", () => ({ TradeAreaComparison: nothing }));
vi.mock("@/components/stores/StoresIndexClient", () => ({ StoresIndexClient: nothing, StoresIndexView: nothing }));
vi.mock("@/components/store-drilldown/StoreKPICards", () => ({ StoreKPICards: nothing }));
vi.mock("@/components/store-drilldown/DepartmentMixChart", () => ({ DepartmentMixChart: nothing }));
vi.mock("@/components/store-drilldown/YearOverYearChart", () => ({ YearOverYearChart: nothing }));
vi.mock("@/components/store-drilldown/TopDepartmentsChart", () => ({ TopDepartmentsChart: nothing }));
vi.mock("@/components/store-drilldown/StoreAnomaliesCard", () => ({ StoreAnomaliesCard: nothing }));
vi.mock("@/components/departments/DepartmentsIndexClient", () => ({ DepartmentsIndexClient: nothing }));
vi.mock("@/components/departments/DepartmentKPICards", () => ({ DepartmentKPICards: nothing }));
vi.mock("@/components/departments/DepartmentByStoreChart", () => ({ DepartmentByStoreChart: nothing }));
vi.mock("@/components/departments/DepartmentTrendChart", () => ({ DepartmentTrendChart: nothing }));
vi.mock("@/components/exceptions/ExceptionsContent", () => ({ ExceptionsContent: nothing }));

import DashboardPage from "@/app/(dashboard)/page";
import StoresIndexPage from "@/app/stores/page";
import StorePage from "@/app/stores/[id]/page";
import DepartmentsIndexPage from "@/app/departments/page";
import DepartmentPage from "@/app/departments/[id]/page";
import ExceptionsPage from "@/app/exceptions/page";
import DetectionQualityPage from "@/app/about/detection-quality/page";
import { API_BASE, sampleRoutes, stubApi } from "../support/summary-samples";

const PAGES: Array<[string, () => Promise<ReactElement>]> = [
  ["dashboard", () => DashboardPage()],
  ["stores index", () => StoresIndexPage()],
  ["store drilldown", () => StorePage({ params: Promise.resolve({ id: "3" }) })],
  ["departments index", () => DepartmentsIndexPage()],
  ["department drilldown", () => DepartmentPage({ params: Promise.resolve({ id: "3" }) })],
  ["exceptions", () => ExceptionsPage({ searchParams: Promise.resolve({}) })],
  ["detection quality", () => DetectionQualityPage()],
];

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe.each(PAGES)("%s page", (_name, renderPage) => {
  it("states its source and data-through date offline", async () => {
    vi.stubEnv("API_MODE", "offline");
    render(await renderPage());
    const el = screen.getByTestId("data-freshness");
    expect(el).toHaveAttribute("data-source", "portal-fixture");
    expect(el).toHaveTextContent("Data through Dec 31, 2025");
  }, 20_000);

  it("states a fallback to the portal fixtures on the page itself", async () => {
    vi.stubEnv("API_MODE", "online");
    vi.stubEnv("API_BASE_URL", "http://api.test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    render(await renderPage());
    const el = screen.getByTestId("data-freshness");
    expect(el).toHaveAttribute("data-source", "portal-fixture");
    expect(el).toHaveTextContent(/could not be reached/i);
  }, 20_000);
});

// The sample API knows store 2 and department 3.
const ONLINE_PAGES: Array<[string, () => Promise<ReactElement>]> = [
  ["dashboard", () => DashboardPage()],
  ["stores index", () => StoresIndexPage()],
  ["store drilldown", () => StorePage({ params: Promise.resolve({ id: "2" }) })],
  ["departments index", () => DepartmentsIndexPage()],
  ["department drilldown", () => DepartmentPage({ params: Promise.resolve({ id: "3" }) })],
  ["exceptions", () => ExceptionsPage({ searchParams: Promise.resolve({}) })],
];

function routesServedFrom(servedFrom: string): Record<string, unknown> {
  const routes = sampleRoutes();
  for (const [path, body] of Object.entries(routes)) {
    if (path.startsWith("/summary/")) routes[path] = { ...(body as object), served_from: servedFrom };
  }
  return routes;
}

describe.each(ONLINE_PAGES)("%s page online", (_name, renderPage) => {
  it("carries the API's served_from for acceptance checks without showing it", async () => {
    vi.stubEnv("API_MODE", "online");
    vi.stubEnv("API_BASE_URL", API_BASE);
    vi.stubGlobal("fetch", stubApi(routesServedFrom("mart")).fetchMock);
    render(await renderPage());
    const el = screen.getByTestId("data-freshness");
    expect(el).toHaveAttribute("data-served-from", "mart");
    expect(el).toHaveAttribute("data-source", "database");
    expect(el).toHaveAttribute("data-through", "2026-03-31");
    expect(document.body).not.toHaveTextContent(/\bmart\b/i);
  }, 20_000);

  it("leaves the attribute out when the API does not send served_from", async () => {
    vi.stubEnv("API_MODE", "online");
    vi.stubEnv("API_BASE_URL", API_BASE);
    vi.stubGlobal("fetch", stubApi().fetchMock);
    render(await renderPage());
    const el = screen.getByTestId("data-freshness");
    expect(el).not.toHaveAttribute("data-served-from");
    expect(el).toHaveAttribute("data-source", "database");
  }, 20_000);
});
