import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { loadDetectionQualityFixture } from "@/lib/fixture-loader";
import type { PageFreshness } from "@/lib/data-source-state";

const { pageData } = vi.hoisted(() => ({ pageData: vi.fn() }));
vi.mock("@/lib/detection-quality-data", () => ({ fetchDetectionQualityPage: pageData }));

import DetectionQualityPage from "@/app/about/detection-quality/page";

function freshness(dataThrough: string, source: PageFreshness["source"] = "database"): PageFreshness {
  return { source, dataThrough, stale: false, portalReason: source === "portal-fixture" ? "offline" : null };
}

afterEach(() => {
  cleanup();
  pageData.mockReset();
});

describe("detection-quality evaluation window", () => {
  it("says the evaluation covers the bundled chain over its fixed window and is not refreshed daily", async () => {
    pageData.mockResolvedValue({ report: loadDetectionQualityFixture(), freshness: freshness("2025-12-31", "portal-fixture") });
    render(await DetectionQualityPage());
    const el = screen.getByTestId("evaluation-window");
    expect(el).toHaveTextContent("the knot-shore chain over its fixed window, Jan 1, 2024 to Dec 31, 2025");
    expect(el).toHaveTextContent(/not refreshed by the daily pipeline/i);
    expect(el).not.toHaveTextContent(/run through/i);
  });

  it("says plainly that the other pages run past it when live data does", async () => {
    pageData.mockResolvedValue({ report: loadDetectionQualityFixture(), freshness: freshness("2026-12-01") });
    render(await DetectionQualityPage());
    const el = screen.getByTestId("evaluation-window");
    expect(el).toHaveTextContent("the knot-shore chain over its fixed window, Jan 1, 2024 to Dec 31, 2025");
    expect(el).toHaveTextContent(/sales and flags on the other pages run through Dec 1, 2026/i);
  });

  it("carries its data source and data-through date for the revalidate route's check", async () => {
    pageData.mockResolvedValue({ report: loadDetectionQualityFixture(), freshness: freshness("2026-12-01") });
    render(await DetectionQualityPage());
    const el = screen.getByTestId("evaluation-window");
    expect(el).toHaveAttribute("data-source", "database");
    expect(el).toHaveAttribute("data-through", "2026-12-01");
  });
});
