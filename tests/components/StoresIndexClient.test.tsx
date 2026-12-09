import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";

/**
 * The store list is a table whose filters and sort live in the URL, as on
 * the exceptions page. These tests drive it through a stubbed search
 * string and router, and check the rows it shows and the URL it asks for.
 */

const nav = vi.hoisted(() => ({ search: "", pathname: "/stores", push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
}));

import { StoresIndexClient, StoresIndexView } from "@/components/stores/StoresIndexClient";
import { DEFAULT_STORES_FILTERS } from "@/lib/stores-filters";
import { shapeStoresSummary, type StoresIndexEntry } from "@/lib/stores-index-data";
import type { StoresSummaryPayload, SummaryBody } from "@/lib/api-types";

const entries: StoresIndexEntry[] = [
  {
    storeId: 1, storeName: "Knot Shore - Kirkwood", tradeAreaProfile: "suburban-family",
    street: "Manchester Rd", subdivision: "Kirkwood", city: "Kirkwood", region: "St. Louis County West",
    openDate: "2009-04-15", totalSales: 100, totalTransactions: 50, exceptionCount: 5,
    severityCounts: { info: 5, warning: 0, critical: 0 },
  },
  {
    storeId: 2, storeName: "Knot Shore - Soulard", tradeAreaProfile: "urban-dense",
    street: "S 7th St", subdivision: "Soulard", city: "St. Louis", region: "St. Louis City",
    openDate: "2024-04-22", totalSales: 300, totalTransactions: 20, exceptionCount: 1,
    severityCounts: { info: 0, warning: 0, critical: 1 },
  },
  {
    storeId: 3, storeName: "Knot Shore - Arnold", tradeAreaProfile: "value-market",
    street: "Jeffco Blvd", subdivision: null, city: "Arnold", region: "Jefferson County",
    openDate: "2012-09-28", totalSales: 200, totalTransactions: 80, exceptionCount: 10,
    severityCounts: { info: 8, warning: 2, critical: 0 },
  },
];

function bodyRows() {
  const [, body] = screen.getAllByRole("rowgroup");
  return within(body).getAllByRole("row");
}
const names = () => bodyRows().map((r) => within(r).getByRole("link").textContent);

beforeEach(() => {
  nav.search = "";
  nav.push.mockReset();
});

describe("StoresIndexClient", () => {
  it("lists every store in a table, highest sales first, each name a link to its page", () => {
    render(<StoresIndexClient entries={entries} />);
    expect(screen.getByRole("table", { name: /stores/i })).toBeInTheDocument();
    expect(names()).toEqual(["Knot Shore - Soulard", "Knot Shore - Arnold", "Knot Shore - Kirkwood"]);
    expect(within(bodyRows()[0]).getByRole("link")).toHaveAttribute("href", "/stores/2");
    expect(screen.getByRole("columnheader", { name: /sales/i })).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 3 of 3 stores");
  });

  it("shows street, area, city, region, profile and opening date on each row", () => {
    render(<StoresIndexClient entries={entries} />);
    const soulard = bodyRows()[0];
    for (const text of ["S 7th St", "Soulard", "St. Louis", "St. Louis City", "Urban / Dense", "Apr 22, 2024"]) {
      expect(soulard).toHaveTextContent(text);
    }
  });

  it("filters by the region, city and profile in the URL", () => {
    nav.search = "region=St.+Louis+City";
    render(<StoresIndexClient entries={entries} />);
    expect(names()).toEqual(["Knot Shore - Soulard"]);
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 3 stores");
    expect(screen.getByLabelText("Region")).toHaveValue("St. Louis City");
  });

  it("says so when no store matches", () => {
    nav.search = "city=Arnold&profile=urban-dense";
    render(<StoresIndexClient entries={entries} />);
    expect(screen.getByText(/no store matches/i)).toBeInTheDocument();
  });

  it("writes a chosen filter to the URL and keeps the others", () => {
    nav.search = "sort=storeName";
    render(<StoresIndexClient entries={entries} />);
    fireEvent.change(screen.getByLabelText("Profile"), { target: { value: "value-market" } });
    expect(nav.push).toHaveBeenCalledWith("/stores?profile=value-market&sort=storeName", { scroll: false });
  });

  it("offers each region, city and profile in the data, with profile labels", () => {
    render(<StoresIndexClient entries={entries} />);
    const options = (label: string) =>
      within(screen.getByLabelText(label)).getAllByRole("option").map((o) => o.textContent);
    expect(options("Region")).toEqual(["All regions", "Jefferson County", "St. Louis City", "St. Louis County West"]);
    expect(options("City")).toEqual(["All cities", "Arnold", "Kirkwood", "St. Louis"]);
    expect(options("Profile")).toEqual(["All profiles", "Suburban / Family", "Urban / Dense", "Value Market"]);
  });

  it("sorts by a column from its header button, and reverses on a second press", () => {
    render(<StoresIndexClient entries={entries} />);
    fireEvent.click(screen.getByRole("button", { name: /^store/i }));
    expect(nav.push).toHaveBeenLastCalledWith("/stores?sort=storeName", { scroll: false });

    nav.search = "sort=storeName";
    nav.push.mockReset();
    render(<StoresIndexClient entries={entries} />);
    const header = screen.getAllByRole("columnheader", { name: /^store/i }).at(-1)!;
    expect(header).toHaveAttribute("aria-sort", "ascending");
    fireEvent.click(within(header).getByRole("button"));
    expect(nav.push).toHaveBeenLastCalledWith("/stores?sort=storeName&dir=desc", { scroll: false });
  });

  it("clears the filters but keeps the sort", () => {
    nav.search = "region=Jefferson+County&sort=openDate";
    render(<StoresIndexClient entries={entries} />);
    fireEvent.click(screen.getByRole("button", { name: /clear filters/i }));
    expect(nav.push).toHaveBeenCalledWith("/stores?sort=openDate", { scroll: false });
  });

  it("uses native buttons and selects, so every control is reachable by keyboard", () => {
    render(<StoresIndexClient entries={entries} />);
    for (const header of screen.getAllByRole("columnheader")) {
      const button = within(header).queryByRole("button");
      if (button) expect(button.tagName).toBe("BUTTON");
    }
    expect(screen.getByLabelText("Region").tagName).toBe("SELECT");
    expect(screen.getByLabelText("City").tagName).toBe("SELECT");
    expect(screen.getByLabelText("Profile").tagName).toBe("SELECT");
  });
});

describe("StoresIndexView before the URL is read", () => {
  it("renders the whole list with the default sort and no handlers", () => {
    render(<StoresIndexView entries={entries} filters={DEFAULT_STORES_FILTERS} />);
    expect(names()).toEqual(["Knot Shore - Soulard", "Knot Shore - Arnold", "Knot Shore - Kirkwood"]);
  });
});

describe("the store list on the knot-shore snapshot", () => {
  const snapshot = JSON.parse(
    readFileSync(path.resolve(__dirname, "../../fixtures/api-snapshots/summary/stores.json"), "utf8"),
  ) as SummaryBody<StoresSummaryPayload>;
  const chain = shapeStoresSummary(snapshot);

  it("lists every store the API lists, with no house number anywhere", () => {
    render(<StoresIndexView entries={chain} filters={DEFAULT_STORES_FILTERS} />);
    expect(bodyRows()).toHaveLength(snapshot.stores.length);
    for (const row of bodyRows()) {
      const cells = within(row).getAllByRole("cell").map((c) => c.textContent ?? "");
      // The street cell is the second; a house number would lead it.
      expect(cells[1]).not.toMatch(/^\s*\d/);
    }
  });
});
