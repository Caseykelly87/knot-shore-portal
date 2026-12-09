import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { StoreHeader } from "@/components/store-drilldown/StoreHeader";
import { shapeStoreSummary } from "@/lib/store-data";
import { storeSummary } from "../support/summary-samples";

const base = {
  storeName: "Knot Shore - Soulard",
  street: "S 7th St",
  subdivision: "Soulard",
  city: "St. Louis",
  zip: "63104",
  region: "St. Louis City",
  tradeAreaProfile: "urban-dense",
  sqft: 32000,
  openDate: "2024-04-22",
};

describe("StoreHeader", () => {
  it("names the street, area, city and region, with no house number", () => {
    render(<StoreHeader {...base} />);
    expect(screen.getByTestId("store-place")).toHaveTextContent("S 7th St · Soulard, St. Louis, MO 63104");
    expect(screen.getByTestId("store-region")).toHaveTextContent("St. Louis City");
    expect(screen.getByText("Urban / Dense")).toBeInTheDocument();
    expect(screen.getByText(/April 22, 2024/)).toBeInTheDocument();
  });

  it("does not repeat an area that has the city's name", () => {
    render(<StoreHeader {...base} subdivision="Kirkwood" city="Kirkwood" zip="63122" street="Manchester Rd" />);
    expect(screen.getByTestId("store-place")).toHaveTextContent(/^Manchester Rd · Kirkwood, MO 63122$/);
  });

  it("leaves out the place fields a chain without places does not have", () => {
    render(<StoreHeader {...base} street={null} subdivision={null} city={null} zip={null} region={null} />);
    expect(screen.queryByTestId("store-place")).toBeNull();
    expect(screen.queryByTestId("store-region")).toBeNull();
  });
});

describe("shapeStoreSummary place fields", () => {
  it("carries the street, area and region from the API's store", () => {
    const view = shapeStoreSummary(storeSummary);
    expect(view).toMatchObject({
      street: "Chesterfield Airport Rd",
      subdivision: "Chesterfield Valley",
      city: "Chesterfield",
      zip: "63017",
      region: "St. Louis County West",
    });
  });
});
