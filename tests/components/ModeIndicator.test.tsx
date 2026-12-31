import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";

describe("ModeIndicator", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    vi.resetModules();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.resetModules();
  });

  it("renders 'Demo Mode' when API_MODE is unset", async () => {
    delete process.env.API_MODE;
    const { ModeIndicator } = await import("@/components/ModeIndicator");
    render(<ModeIndicator />);
    expect(screen.getByText(/demo mode/i)).toBeInTheDocument();
  });

  it("renders 'Demo Mode' when API_MODE is offline", async () => {
    process.env.API_MODE = "offline";
    const { ModeIndicator } = await import("@/components/ModeIndicator");
    render(<ModeIndicator />);
    expect(screen.getByText(/demo mode/i)).toBeInTheDocument();
  });

  it("renders 'Live Mode' when API_MODE is online", async () => {
    process.env.API_MODE = "online";
    const { ModeIndicator } = await import("@/components/ModeIndicator");
    render(<ModeIndicator />);
    expect(screen.getByText("Live Mode")).toBeInTheDocument();
  });

  it("makes no claim about where a page's data came from", async () => {
    // The footer renders before the page reads its data, so a data-source
    // claim here could not be true; each page carries DataFreshness instead.
    process.env.API_MODE = "online";
    const { ModeIndicator } = await import("@/components/ModeIndicator");
    render(<ModeIndicator />);
    const el = screen.getByTestId("mode-indicator");
    expect(el).not.toHaveTextContent(/live data|fallback|fixture/i);
    // Said in text a screen reader reads, not in an aria-label, which a span
    // without a role does not reliably carry.
    expect(el).not.toHaveAttribute("aria-label");
    expect(el).toHaveTextContent(/each data page states its own data source/i);
    expect(el).toHaveTextContent(/portal mode: live mode/i);
  });
});
