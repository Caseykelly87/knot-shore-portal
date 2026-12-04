import { describe, it, expect, afterEach, vi } from "vitest";
import { fetchExceptionsData, shapeExceptionsSummary } from "@/lib/exceptions-data-server";
import type { ExceptionsSummaryPayload } from "@/lib/api-types";
import { readSnapshot } from "../support/snapshot-proof";
import "../support/warm-fixtures";

afterEach(() => vi.unstubAllEnvs());

describe("exceptions: the API snapshot against the offline fixtures", () => {
  it("gives the same page data", async () => {
    vi.stubEnv("API_MODE", "offline");
    const { freshness: _freshness, ...fromFixtures } = await fetchExceptionsData();
    const fromSnapshot = shapeExceptionsSummary(
      readSnapshot<ExceptionsSummaryPayload>("summary/exceptions.json"),
    );

    expect(fromSnapshot.rows.length).toBeGreaterThan(0);
    expect(fromSnapshot).toEqual(fromFixtures);
  });
});
