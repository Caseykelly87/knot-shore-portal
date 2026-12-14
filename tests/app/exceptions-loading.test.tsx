import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import Loading from "@/app/exceptions/loading";
import { PAGE_UPSTREAM_BUDGET_MS } from "@/lib/api-mode";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("exceptions loading state", () => {
  it("shows the page title and skeleton blocks while the page renders", () => {
    vi.stubEnv("API_MODE", "offline");
    const { container } = render(<Loading />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Exceptions");
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(10);
    expect(screen.getByTestId("exceptions-loading")).toHaveTextContent("Loading the exceptions.");
  });

  it("says offline that it is loading, with no mention of the API", () => {
    vi.stubEnv("API_MODE", "offline");
    render(<Loading />);
    expect(screen.getByTestId("exceptions-loading")).not.toHaveTextContent("API");
  });

  it("gives the longest wait online, taken from the page budget", () => {
    vi.stubEnv("API_MODE", "online");
    render(<Loading />);
    const seconds = Math.round(PAGE_UPSTREAM_BUDGET_MS / 1000);
    expect(screen.getByTestId("exceptions-loading")).toHaveTextContent(
      `After a quiet spell the API can take up to ${seconds} seconds to start.`,
    );
  });
});
