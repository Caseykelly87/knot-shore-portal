import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { StoreKPICards } from "@/components/store-drilldown/StoreKPICards";

describe("StoreKPICards", () => {
  it("describes the exception count without assuming how many years the data covers", () => {
    render(
      <StoreKPICards
        periodLabel="Jan to Mar 2026"
        totalSales={1}
        totalTransactions={1}
        activeExceptions={3}
        avgLaborCostPct={0.1}
      />,
    );
    expect(screen.queryByText(/both years/i)).toBeNull();
    expect(screen.getByText("All flags at this store, whole data window")).toBeInTheDocument();
    expect(screen.getAllByText("Jan to Mar 2026").length).toBeGreaterThan(0);
  });
});
