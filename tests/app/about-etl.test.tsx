import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";

vi.mock("@/components/about/MermaidDiagram", () => ({
  MermaidDiagram: () => null,
}));

import EtlPage from "@/app/about/etl/page";

describe("/about/etl page, holdout wording", () => {
  it("says the thresholds were not fitted to the holdout seed, not to the training seed", () => {
    const { container } = render(<EtlPage />);
    const text = (container.textContent ?? "").replace(/\s+/g, " ");

    expect(text).toContain(
      "The thresholds come from seed 42's clean days, so that shows they were not fitted to seed 43's injected rows or clean days.",
    );
    expect(text).not.toMatch(/not fitted to the specific injected rows/);
    expect(text).not.toMatch(/not fitted to one seed's clean days/);
  });
});
