import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";

vi.mock("@/components/about/MermaidDiagram", () => ({
  MermaidDiagram: () => null,
}));

import PortalPage from "@/app/about/portal/page";
import { loadDepartmentMetricsFixture, loadStoreMetricsFixture } from "@/lib/fixture-loader";
import { dateRange } from "@/lib/fixture-window";

describe("/about/portal page, row fixture window", () => {
  const { container } = render(<PortalPage />);
  const text = (container.textContent ?? "").replace(/\s+/g, " ");
  const stores = loadStoreMetricsFixture().items;
  const departments = loadDepartmentMetricsFixture().items;

  it("states the window the offline row routes hold, as the fixtures carry it", () => {
    const range = dateRange(stores)!;
    expect(text).toContain("X-Fixture-Window");
    expect(text).toContain(`${range.start} to ${range.end}`);
    expect(dateRange(departments)).toEqual(range);
  });

  it("states the row counts of the trimmed fixtures", () => {
    expect(text).toContain(`${stores.length.toLocaleString("en-US")} store-day rows`);
    expect(text).toContain(`${departments.length.toLocaleString("en-US")} department rows`);
  });
});
