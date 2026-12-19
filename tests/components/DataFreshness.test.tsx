import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { DataFreshness } from "@/components/DataFreshness";
import type { PageFreshness } from "@/lib/data-source-state";

function renderWith(freshness: PageFreshness) {
  render(<DataFreshness freshness={freshness} page="/stores" />);
  return screen.getByTestId("data-freshness");
}

describe("DataFreshness", () => {
  it("names the live database and the data-through date", () => {
    const el = renderWith({ source: "database", dataThrough: "2026-12-01", stale: false, portalReason: null });
    expect(el).toHaveTextContent("Source: Live database");
    expect(el).toHaveTextContent("Data through Dec 1, 2026");
    expect(el).toHaveAttribute("data-source", "database");
    expect(el).toHaveAttribute("data-through", "2026-12-01");
    expect(screen.queryByText(/stale/i)).toBeNull();
  });

  it("shows a stale badge when the API says the data is stale", () => {
    const el = renderWith({ source: "database", dataThrough: "2026-11-25", stale: true, portalReason: null });
    expect(screen.getByText("Stale")).toBeInTheDocument();
    expect(el).toHaveAttribute("data-stale", "true");
  });

  it("says the API is serving its own fixtures", () => {
    const el = renderWith({ source: "api-fixture", dataThrough: "2025-12-31", stale: false, portalReason: null });
    expect(el).toHaveTextContent("Source: API fixtures");
    expect(el).toHaveTextContent(
      "The API is serving its bundled files instead of its database: the knot-shore chain's frozen window, Jan 1, 2024 to Dec 31, 2025.",
    );
  });

  it("says the page fell back to the portal fixtures because the API failed", () => {
    const el = renderWith({ source: "portal-fixture", dataThrough: "2025-12-31", stale: false, portalReason: "upstream_failed" });
    expect(el).toHaveTextContent("Source: Portal fixtures");
    expect(el).toHaveTextContent(
      "The API could not be reached when this page was built, so it shows the portal's copy of the knot-shore chain's frozen window, Jan 1, 2024 to Dec 31, 2025; it is built again from the API on the first visit after 5 minutes.",
    );
  });

  it("describes offline mode as the bundled demo data", () => {
    const el = renderWith({ source: "portal-fixture", dataThrough: "2025-12-31", stale: false, portalReason: "offline" });
    expect(el).toHaveTextContent("Source: Portal fixtures");
    expect(el).toHaveTextContent("Demo mode: the knot-shore chain's frozen window, Jan 1, 2024 to Dec 31, 2025.");
    expect(el).not.toHaveTextContent(/reference data/i);
    expect(el).not.toHaveTextContent(/could not be reached/i);
  });

  it("copes with no data-through date", () => {
    const el = renderWith({ source: "database", dataThrough: null, stale: false, portalReason: null });
    expect(el).toHaveTextContent("No data loaded yet");
  });

  it("carries which part of the API answered in an attribute, not in the text", () => {
    const el = renderWith({
      source: "database",
      dataThrough: "2026-12-01",
      stale: false,
      portalReason: null,
      servedFrom: "landing",
    });
    expect(el).toHaveAttribute("data-served-from", "landing");
    expect(el).not.toHaveTextContent(/landing/i);
  });

  it("has no served-from attribute when the page does not know it", () => {
    const el = renderWith({ source: "portal-fixture", dataThrough: "2025-12-31", stale: false, portalReason: "offline" });
    expect(el).not.toHaveAttribute("data-served-from");
  });
});
