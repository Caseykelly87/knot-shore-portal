import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import type { ReactElement } from "react";
import { axeViolations } from "./axe";

/**
 * Every public page, rendered offline from the bundled fixtures inside a
 * main landmark as the root layout places it, must have no axe-core
 * violation. Charts draw nothing in jsdom (they need a measured size), so
 * they are rendered as nothing here, as in the other page tests.
 */

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
const { nothing } = vi.hoisted(() => ({ nothing: () => null }));
vi.mock("@/components/dashboard/SalesTrendChart", () => ({ SalesTrendChart: nothing }));
vi.mock("@/components/dashboard/TopStoresChart", () => ({ TopStoresChart: nothing }));
vi.mock("@/components/store-drilldown/DepartmentMixChart", () => ({ DepartmentMixChart: nothing }));
vi.mock("@/components/store-drilldown/YearOverYearChart", () => ({ YearOverYearChart: nothing }));
vi.mock("@/components/store-drilldown/TopDepartmentsChart", () => ({ TopDepartmentsChart: nothing }));
vi.mock("@/components/departments/DepartmentByStoreChart", () => ({ DepartmentByStoreChart: nothing }));
vi.mock("@/components/departments/DepartmentTrendChart", () => ({ DepartmentTrendChart: nothing }));
vi.mock("@/components/about/MermaidDiagram", () => ({ MermaidDiagram: nothing }));

import DashboardPage from "@/app/(dashboard)/page";
import StoresIndexPage from "@/app/stores/page";
import StorePage from "@/app/stores/[id]/page";
import DepartmentsIndexPage from "@/app/departments/page";
import DepartmentPage from "@/app/departments/[id]/page";
import ExceptionsPage from "@/app/exceptions/page";
import PipelinePage from "@/app/pipeline/page";
import AboutPage from "@/app/about/page";
import AboutApiPage from "@/app/about/api/page";
import AboutArchitecturePage from "@/app/about/architecture/page";
import AboutDecisionsPage from "@/app/about/decisions/page";
import AboutDetectionQualityPage from "@/app/about/detection-quality/page";
import AboutEtlPage from "@/app/about/etl/page";
import AboutLessonsPage from "@/app/about/lessons/page";
import AboutOperationsPage from "@/app/about/operations/page";
import AboutPortalPage from "@/app/about/portal/page";
import AboutSimEnginePage from "@/app/about/sim-engine/page";
import { TopNav } from "@/components/TopNav";

type Page = () => ReactElement | Promise<ReactElement>;
const PAGES: Array<[string, Page]> = [
  ["/", () => DashboardPage()],
  ["/stores", () => StoresIndexPage()],
  ["/stores/3", () => StorePage({ params: Promise.resolve({ id: "3" }) })],
  ["/departments", () => DepartmentsIndexPage()],
  ["/departments/3", () => DepartmentPage({ params: Promise.resolve({ id: "3" }) })],
  ["/exceptions", () => ExceptionsPage({ searchParams: Promise.resolve({}) })],
  ["/pipeline", () => PipelinePage()],
  ["/about", () => AboutPage()],
  ["/about/api", () => AboutApiPage()],
  ["/about/architecture", () => AboutArchitecturePage()],
  ["/about/decisions", () => AboutDecisionsPage()],
  ["/about/detection-quality", () => AboutDetectionQualityPage()],
  ["/about/etl", () => AboutEtlPage()],
  ["/about/lessons", () => AboutLessonsPage()],
  ["/about/operations", () => AboutOperationsPage()],
  ["/about/portal", () => AboutPortalPage()],
  ["/about/sim-engine", () => AboutSimEnginePage()],
];

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe.each(PAGES)("%s", (_path, renderPage) => {
  it("has no axe-core violations", async () => {
    vi.stubEnv("API_MODE", "offline");
    const page = await renderPage();
    const { container } = render(
      <>
        <TopNav showSignIn={false} />
        <main id="main">{page}</main>
      </>,
    );
    expect(await axeViolations(container)).toEqual([]);
  }, 30_000);
});
