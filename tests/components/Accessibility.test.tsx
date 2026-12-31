import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

/**
 * Keyboard and contrast fixes from the accessibility check of the public
 * and triage pages: landmarks with names, the current page marked, a
 * visible focus outline on the dark header, filter chips that keep
 * full-contrast text, and KPI deltas in colours that pass 4.5:1.
 */

const nav = vi.hoisted(() => ({ pathname: "/stores" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
}));

import { TopNav } from "@/components/TopNav";
import { FilterSidebar } from "@/components/exceptions/FilterSidebar";
import { KPICard } from "@/components/dashboard/KPICard";

describe("TopNav", () => {
  it("is a named navigation landmark that marks the current page", () => {
    render(<TopNav showSignIn={false} />);
    const main = screen.getByRole("navigation", { name: "Main" });
    const current = main.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent("Stores");
  });

  it("gives every header link a light focus outline against the dark header", () => {
    render(<TopNav showSignIn />);
    for (const link of screen.getAllByRole("link")) {
      expect(link.className).toContain("focus-visible:outline-brand-salt-white");
    }
  });
});

describe("FilterSidebar severity chips", () => {
  it("names the group, says which level is chosen, and never dims a level's text", () => {
    render(
      <FilterSidebar
        query={{ page: 1, severity: "warning" }}
        ruleOptions={["revenue_band"]}
        storeOptions={[{ id: 1, name: "Kirkwood" }]}
        matching={1}
        windowTotal={2}
        onChange={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    const group = screen.getByRole("group", { name: "Severity" });
    const chips = Array.from(group.querySelectorAll("button"));
    expect(chips.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
    for (const chip of chips) expect(chip.className).not.toMatch(/\bopacity-/);
    expect(screen.getByRole("group", { name: "Date range" })).toBeInTheDocument();
  });
});

describe("KPICard deltas", () => {
  it("uses colours with at least 4.5:1 contrast on the card", () => {
    const { rerender, container } = render(
      <KPICard label="Sales" value="$1" popDelta={-0.1} yoyDelta={null} deltaSemantics="higher-is-good" />,
    );
    const html = () => container.innerHTML;
    expect(html()).toContain("text-severity-critical-strong");
    expect(html()).not.toMatch(/text-brand-shore-rust|text-brand-sea-glass|text-muted-foreground\/70/);
    rerender(<KPICard label="Sales" value="$1" popDelta={0.1} yoyDelta={0.2} deltaSemantics="neutral" />);
    expect(html()).not.toContain("text-brand-sea-glass");
  });
});
