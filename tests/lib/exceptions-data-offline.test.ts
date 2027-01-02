import { describe, it, expect, afterEach, vi } from "vitest";
import { fetchExceptionsPage } from "@/lib/exceptions-data-server";
import anomalies from "@/fixtures/anomalies.json";

/**
 * The offline copy against the complete flag file it is built from.
 * The expected counts are taken from fixtures/anomalies.json directly,
 * not from the loader, so a copy that drops the older flags fails here.
 */

type Flag = (typeof anomalies.items)[number];

function countsBetween(from: string, to: string) {
  const inRange = anomalies.items.filter((f: Flag) => f.date >= from && f.date <= to);
  const counts = { info: 0, warning: 0, critical: 0 };
  for (const f of inRange) counts[f.severity_level as keyof typeof counts] += 1;
  return { total: inRange.length, counts };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("/exceptions offline answers dated queries from every flag", () => {
  it("counts the first quarter of 2024, which is older than the newest 1,000 flags", async () => {
    const expected = countsBetween("2024-01-01", "2024-03-31");
    expect(expected.total).toBe(179);

    const data = await fetchExceptionsPage({ page: 1, dateFrom: "2024-01-01", dateTo: "2024-03-31" });

    expect(data.total).toBe(179);
    expect(data.window.total).toBe(179);
    expect(data.window.severityCounts).toEqual(expected.counts);
    expect(data.window.severityCounts).toEqual({ info: 76, warning: 81, critical: 22 });
    expect(data.rows).toHaveLength(50);
    expect(data.rows.every((r) => r.date >= "2024-01-01" && r.date <= "2024-03-31")).toBe(true);
    expect(data.rows[0].storeName).not.toMatch(/^Store \d+$/);
    expect(data.offlineCopy).toMatchObject({ held: 1199, of: 1199, range: "inside" });
  });

  it("counts every flag in April 2024, where the newest 1,000 begin", async () => {
    const data = await fetchExceptionsPage({ page: 1, dateFrom: "2024-04-01", dateTo: "2024-04-30" });
    expect(data.total).toBe(countsBetween("2024-04-01", "2024-04-30").total);
    expect(data.total).toBe(45);
  });

  it("pages through every flag of the window, oldest included", async () => {
    const data = await fetchExceptionsPage({ page: 24 });
    expect(data.total).toBe(1199);
    expect(data.pageCount).toBe(24);
    expect(data.rows.at(-1)?.date).toBe("2024-01-01");
  });

  it("answers the same from the fallback when the API cannot be reached", async () => {
    vi.stubEnv("API_MODE", "online");
    vi.stubEnv("API_BASE_URL", "http://api.test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    const data = await fetchExceptionsPage({ page: 1, dateFrom: "2024-01-01", dateTo: "2024-03-31" });

    expect(data.freshness.source).toBe("portal-fixture");
    expect(data.total).toBe(179);
    expect(data.window.severityCounts).toEqual({ info: 76, warning: 81, critical: 22 });
  });
});

describe("/exceptions offline says when a range is not in the copy", () => {
  it("marks a range after the copy's last date as outside it, not as zero flags", async () => {
    const data = await fetchExceptionsPage({ page: 1, dateFrom: "2026-12-01", dateTo: "2026-12-07" });
    expect(data.offlineCopy).toEqual({
      start: "2024-01-01",
      end: "2025-12-31",
      held: 1199,
      of: 1199,
      range: "outside",
    });
  });

  it("marks a range that runs past the copy's last date as partly outside it", async () => {
    const data = await fetchExceptionsPage({ page: 1, dateFrom: "2025-12-01", dateTo: "2026-01-31" });
    expect(data.offlineCopy?.range).toBe("partly-outside");
    expect(data.total).toBe(countsBetween("2025-12-01", "2025-12-31").total);
  });
});
