import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { DetectionQuality } from "@/lib/types";
import { loadDetectionQualityFixture } from "@/lib/fixture-loader";

vi.mock("@/lib/detection-quality-data", () => ({
  fetchDetectionQuality: vi.fn(),
}));

import { fetchDetectionQuality } from "@/lib/detection-quality-data";
import DetectionQualityPage from "@/app/about/detection-quality/page";

const mockFetch = vi.mocked(fetchDetectionQuality);

function buildPayload(overrides: Partial<DetectionQuality> = {}): DetectionQuality {
  return {
    global: { injected_pairs: 100, matched_pairs: 45, recall: 0.45 },
    by_anomaly_type: {
      missing_department: { injected: 40, matched: 40, recall: 1.0 },
      integrity_breach: { injected: 60, matched: 5, recall: 0.083 },
    },
    false_positive_rate: 0.05,
    false_positives: 50,
    negative_universe: 1000,
    flag_rate: 0.1,
    total_flags: 120,
    total_metric_rows: 1200,
    scored_rules: {
      department_coverage: {
        target_anomaly_types: ["missing_department"],
        target_store_days: 40,
        flagged_store_days: 40,
        true_positives: 40,
        recall: 1.0,
        false_positives: 0,
        other_injected_store_days: 0,
      },
      department_reconciliation: {
        target_anomaly_types: ["integrity_breach"],
        target_store_days: 60,
        flagged_store_days: 55,
        true_positives: 5,
        recall: 0.083,
        false_positives: 50,
        other_injected_store_days: 0,
      },
    },
    unscored_rules: {
      revenue_band: { flagged_store_days: 7, on_clean_store_days: 5, on_injected_store_days: 2 },
    },
    unlabelled_outlier_store_days: 5,
    scope: {
      matching: "store_day",
      injected_anomaly_types: ["integrity_breach", "missing_department"],
      scored_rule_ids: ["department_coverage", "department_reconciliation"],
      unscored_rule_ids: ["revenue_band"],
      global_and_false_positive_rate_cover: "scored_rules",
      thresholds_derived_from_this_data: true,
      limits: "These figures are a regression check on this sim, not an accuracy estimate.",
    },
    contract: {
      covers: "scored_rules",
      rule_ids: ["department_coverage", "department_reconciliation"],
      description: "Regression floor for the scored department rules only.",
      global_recall_threshold: 0.35,
      fpr_threshold: 0.1,
      passes: true,
      reasons: [],
    },
    ...overrides,
  };
}

describe("/about/detection-quality page", () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it("renders the heading and the view-source link to evaluate_detection.py", async () => {
    mockFetch.mockResolvedValue(buildPayload());
    render(await DetectionQualityPage());

    expect(
      screen.getByRole("heading", { name: /detection quality/i, level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view source on github/i })).toHaveAttribute(
      "href",
      expect.stringContaining("evaluate_detection.py"),
    );
  });

  it("shows the report's limits sentence", async () => {
    mockFetch.mockResolvedValue(buildPayload());
    render(await DetectionQualityPage());

    expect(screen.getByTestId("limits")).toHaveTextContent(
      "These figures are a regression check on this sim, not an accuracy estimate.",
    );
    expect(screen.getByTestId("thresholds-note")).toBeInTheDocument();
  });

  it("never shows the verdict without the rules it covers and its own description", async () => {
    mockFetch.mockResolvedValue(buildPayload());
    render(await DetectionQualityPage());

    const banner = screen.getByTestId("verdict-banner");
    expect(banner).toHaveAttribute("data-passes", "true");
    expect(within(banner).getByText("Holds")).toBeInTheDocument();
    const scope = within(banner).getByTestId("verdict-scope");
    expect(scope).toHaveTextContent("Department coverage, Department reconciliation only.");
    expect(scope).toHaveTextContent("Regression floor for the scored department rules only.");
    expect(
      within(banner).getByRole("link", { name: /detection-contract-thresholds decision/i }),
    ).toHaveAttribute("href", "/about/decisions#detection-contract-thresholds");
  });

  it("shows the failure reasons when the floor is broken", async () => {
    mockFetch.mockResolvedValue(
      buildPayload({
        contract: {
          ...buildPayload().contract,
          passes: false,
          reasons: ["scored rules: false_positive_rate 0.190 above threshold 0.1"],
        },
      }),
    );
    render(await DetectionQualityPage());

    const banner = screen.getByTestId("verdict-banner");
    expect(banner).toHaveAttribute("data-passes", "false");
    expect(within(banner).getByText("Broken")).toBeInTheDocument();
    expect(within(screen.getByTestId("verdict-reasons")).getByText(/above threshold/)).toBeInTheDocument();
  });

  it("lists scored rules with caught over injected and their false positives", async () => {
    mockFetch.mockResolvedValue(buildPayload());
    render(await DetectionQualityPage());

    const rows = within(screen.getByTestId("scored-table")).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    const cells = within(rows[1]).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("Department reconciliation");
    expect(cells[2]).toHaveTextContent("5 / 60");
    expect(cells[4]).toHaveTextContent("50");
  });

  it("lists unscored rules by flag counts only, with no recall", async () => {
    mockFetch.mockResolvedValue(buildPayload());
    render(await DetectionQualityPage());

    const table = screen.getByTestId("unscored-table");
    expect(within(table).queryByText(/recall/i)).toBeNull();
    const cells = within(within(table).getAllByRole("row")[1]).getAllByRole("cell");
    expect(cells.map((c) => c.textContent)).toEqual(["Revenue band", "7", "5", "2"]);
    expect(screen.getByTestId("unlabelled-summary")).toHaveTextContent(
      "5 clean store-days are flagged only by these rules.",
    );
  });

  it("does not present a single overall accuracy figure", async () => {
    mockFetch.mockResolvedValue(loadDetectionQualityFixture());
    const { container } = render(await DetectionQualityPage());

    expect(container.textContent).not.toMatch(/overall (accuracy|recall)|\bPASS\b|detection accuracy of/i);
  });

  it("shows the canonical numbers when serving the bundled fixture", async () => {
    mockFetch.mockResolvedValue(loadDetectionQualityFixture());
    render(await DetectionQualityPage());

    expect(screen.getByTestId("scored-summary")).toHaveTextContent(
      "Together these rules caught 295 of 297 injected store-days and flagged 0 of 5,551 clean store-days.",
    );
    expect(screen.getByTestId("unlabelled-summary")).toHaveTextContent(
      "61 clean store-days are flagged only by these rules. Across all 9 rules there are 476 flags over 5,848 store-days.",
    );
    const margin = within(screen.getByTestId("scored-table"))
      .getAllByRole("row")
      .find((r) => r.textContent?.includes("Gross margin band"))!;
    expect(margin).toHaveTextContent("67 / 69");
  });
});
