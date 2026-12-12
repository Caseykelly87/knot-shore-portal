import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { StoreAnomaliesCard } from "@/components/store-drilldown/StoreAnomaliesCard";

function flag(date: string, severity: string) {
  return { date, severity, ruleId: "revenue_band", description: `${severity} on ${date}` };
}

describe("StoreAnomaliesCard", () => {
  it("lists the most recent exceptions first, whatever their severity", () => {
    const old = Array.from({ length: 12 }, (_, i) => flag(`2024-01-${String(i + 1).padStart(2, "0")}`, "critical"));
    render(<StoreAnomaliesCard storeId={3} anomalies={[...old, flag("2025-12-30", "info"), flag("2025-12-31", "warning")]} />);
    const items = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(items).toHaveLength(10);
    expect(items[0]).toContain("warning on 2025-12-31");
    expect(items[1]).toContain("info on 2025-12-30");
    expect(items[2]).toContain("critical on 2024-01-12");
  });
});
