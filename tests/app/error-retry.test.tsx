import type { JSX } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import DashboardError from "@/app/(dashboard)/error";
import StoresError from "@/app/stores/error";
import DepartmentsError from "@/app/departments/error";
import StoreError from "@/app/stores/[id]/error";
import DepartmentError from "@/app/departments/[id]/error";
import ExceptionsError from "@/app/exceptions/error";
import GlobalError from "@/app/global-error";

/**
 * Next.js 16 hands every error boundary both reset and retry. reset only
 * clears the boundary and re-renders what already failed; retry refreshes
 * the route from the server first. A page that failed while fetching from
 * the API recovers only through retry, so Try again must call retry and
 * leave reset alone.
 */

type Boundary = (props: {
  error: Error & { digest?: string };
  retry: () => void;
}) => JSX.Element;

describe.each<[string, Boundary]>([
  ["/", DashboardError],
  ["/stores", StoresError],
  ["/departments", DepartmentsError],
  ["/stores/[id]", StoreError],
  ["/departments/[id]", DepartmentError],
  ["/exceptions", ExceptionsError],
  ["global", GlobalError],
])("%s error boundary", (_route, Boundary) => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("calls retry, not reset, when Try again is clicked", () => {
    const retry = vi.fn();
    const reset = vi.fn();
    // Spread so the test can pass reset as Next.js does, though the
    // component's props do not declare it.
    const props = { error: new Error("x"), retry, reset };
    render(<Boundary {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
  });
});

describe("global error boundary", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("renders the heading and the digest when present", () => {
    const error = Object.assign(new Error("boom"), { digest: "xyz321" });
    render(<GlobalError error={error} retry={() => {}} />);
    expect(
      screen.getByRole("heading", { name: /something went wrong/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/xyz321/)).toBeInTheDocument();
  });

  it("omits the digest line when no digest is attached", () => {
    render(<GlobalError error={new Error("x")} retry={() => {}} />);
    expect(screen.queryByText(/digest:/i)).not.toBeInTheDocument();
  });
});
