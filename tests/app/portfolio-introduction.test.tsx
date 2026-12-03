import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { DECISIONS } from "@/lib/about/decisions";

// Charts and client widgets are not under test; render them as nothing.
const { nothing } = vi.hoisted(() => ({ nothing: () => null }));
vi.mock("@/components/dashboard/KPICardsRow", () => ({ KPICardsRow: nothing }));
vi.mock("@/components/dashboard/SalesTrendChart", () => ({ SalesTrendChart: nothing }));
vi.mock("@/components/dashboard/TopStoresChart", () => ({ TopStoresChart: nothing }));
vi.mock("@/components/dashboard/ExceptionSeverityCard", () => ({ ExceptionSeverityCard: nothing }));
vi.mock("@/components/dashboard/TradeAreaComparison", () => ({ TradeAreaComparison: nothing }));

import DashboardPage from "@/app/(dashboard)/page";
import AboutPage from "@/app/about/page";
import "../support/warm-fixtures";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("a first-time visitor is told what the site is", () => {
  it("home page says the chain is fictional and the project a portfolio piece, offline", async () => {
    vi.stubEnv("API_MODE", "offline");
    render(await DashboardPage());
    const intro = screen.getByTestId("portfolio-intro");
    expect(intro).toHaveTextContent("fictional grocery chain");
    expect(intro).toHaveTextContent("portfolio project");
    expect(intro).toHaveTextContent("simulator");
  }, 20_000);

  it("home page shows the same introduction when the API is unreachable online", async () => {
    vi.stubEnv("API_MODE", "online");
    vi.stubEnv("API_BASE_URL", "http://api.test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    render(await DashboardPage());
    expect(screen.getByTestId("portfolio-intro")).toHaveTextContent("fictional grocery chain");
  }, 20_000);

  it("/about says the chain is fictional and that sign-in is left out on purpose", () => {
    render(<AboutPage />);
    expect(screen.getByTestId("portfolio-intro")).toHaveTextContent("fictional grocery chain");
    expect(screen.getByTestId("no-sign-in-note")).toHaveTextContent("No sign-in, by design");
  });

  it("the decisions list carries the sign-in decision", () => {
    const titles = DECISIONS.flatMap((c) => c.entries.map((e) => e.title));
    expect(titles).toContain("No sign-in on this site");
  });
});
