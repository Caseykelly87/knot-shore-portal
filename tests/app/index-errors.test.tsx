import type { JSX } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import DashboardError from "@/app/(dashboard)/error";
import StoresError from "@/app/stores/error";
import DepartmentsError from "@/app/departments/error";

/**
 * The dashboard, /stores and /departments each have their own error
 * boundary, so a failed render keeps the site header and offers a retry
 * instead of falling through to global-error, which replaces the whole
 * page.
 */

type Boundary = (props: {
  error: Error & { digest?: string };
  reset: () => void;
}) => JSX.Element;

describe.each<[string, Boundary, RegExp, RegExp, RegExp, string]>([
  ["/", DashboardError, /dashboard didn't load/i, /dashboard hit an error/i, /about the project/i, "/about"],
  ["/stores", StoresError, /stores didn't load/i, /store index hit an error/i, /back to dashboard/i, "/"],
  ["/departments", DepartmentsError, /departments didn't load/i, /department index hit an error/i, /back to dashboard/i, "/"],
])("%s error boundary", (_route, Boundary, heading, copy, linkName, href) => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("renders the failure heading, recovery copy, link and digest", () => {
    const error = Object.assign(new Error("fetch failed"), { digest: "ghi789" });
    render(<Boundary error={error} reset={() => {}} />);

    expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    expect(screen.getByText(copy)).toBeInTheDocument();
    expect(screen.getByText(/ghi789/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: linkName })).toHaveAttribute("href", href);
  });

  it("invokes reset when the retry button is clicked", () => {
    const reset = vi.fn();
    render(<Boundary error={new Error("x")} reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("omits the digest line when no digest is attached", () => {
    render(<Boundary error={new Error("x")} reset={() => {}} />);
    expect(screen.queryByText(/digest:/i)).not.toBeInTheDocument();
  });

  it("logs the error for the server logs", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Boundary error={new Error("boom")} reset={() => {}} />);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("server component render failed"),
      expect.objectContaining({ message: "boom" }),
    );
  });
});
