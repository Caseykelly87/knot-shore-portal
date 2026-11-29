import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { ExceptionTable } from "@/components/exceptions/ExceptionTable";
import type { ExceptionRow } from "@/lib/exceptions-data";

const row: ExceptionRow = {
  date: "2025-03-04",
  storeId: 7,
  storeName: "Knot Shore - Soulard",
  ruleId: "department_coverage",
  severity: "warning",
  actualValue: 9,
  expectedLow: 10,
  expectedHigh: 10,
  distanceFromBand: 1,
  severityScore: 1,
  description: "9 department rows (expected 10)",
};

describe("ExceptionTable keyboard access", () => {
  it("gives every row a focusable button that opens its detail sheet", () => {
    const onRowSelect = vi.fn();
    render(<ExceptionTable rows={[row]} onRowSelect={onRowSelect} />);

    const button = screen.getByRole("button", {
      name: /show details: department coverage, knot shore - soulard/i,
    });
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(onRowSelect).toHaveBeenCalledTimes(1);
    expect(onRowSelect).toHaveBeenCalledWith(row);
  });
});
