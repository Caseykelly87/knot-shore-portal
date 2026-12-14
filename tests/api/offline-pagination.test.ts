import { describe, it, expect, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";

import { GET as storeMetricsGET } from "@/app/api/store-metrics/route";
import { GET as departmentMetricsGET } from "@/app/api/department-metrics/route";
import { GET as anomaliesGET } from "@/app/api/anomalies/route";
import { GET as dimStoresGET } from "@/app/api/dim-stores/route";
import {
  loadStoreMetricsFixture,
  loadDepartmentMetricsFixture,
  loadAnomaliesFixture,
  loadDimStoresFixture,
} from "@/lib/fixture-loader";

// Offline, the paginated /api/* routes answer the way the API does: the
// same filters, the same envelope, a page size capped at 200. Each
// assertion is derived from the fixture rather than a hard-coded count.
// (store-metrics and department-metrics hold the last 28 days of the
// window and answer only a range that starts inside it; see
// offline-row-window.test.ts and offline-coverage.test.ts.)
const IN_COPY = "start_date=2025-12-04";

afterEach(() => {
  vi.unstubAllEnvs();
});

interface Page {
  total: number;
  limit: number;
  offset: number;
  items: unknown[];
}

async function get(
  handler: (req: NextRequest) => Promise<Response>,
  query: string,
): Promise<{ status: number; body: Page }> {
  vi.stubEnv("API_MODE", "offline");
  const res = await handler(new NextRequest(`http://localhost/api/x${query}`));
  return { status: res.status, body: await res.json() };
}

describe("offline store-metrics", () => {
  const fixture = loadStoreMetricsFixture().items;

  it("returns one store's rows for store_id", async () => {
    const { body } = await get(storeMetricsGET, `?${IN_COPY}&store_id=3&limit=200`);
    const expected = fixture.filter((r) => r.store_id === 3);
    expect(body.total).toBe(expected.length);
    expect(body.items).toEqual(expected.slice(0, 200));
  });

  it("returns only rows inside the date window", async () => {
    const { body } = await get(
      storeMetricsGET,
      "?start_date=2025-12-10&end_date=2025-12-20&limit=200",
    );
    const expected = fixture.filter((r) => r.date >= "2025-12-10" && r.date <= "2025-12-20");
    expect(body.total).toBe(expected.length);
    expect(body.items).toEqual(expected.slice(0, 200));
  });

  it("walks every row through pages of 200 without gaps or repeats", async () => {
    const seen: unknown[] = [];
    for (let offset = 0; ; offset += 200) {
      const { body } = await get(storeMetricsGET, `?${IN_COPY}&limit=200&offset=${offset}`);
      expect(body.limit).toBe(200);
      expect(body.items.length).toBeLessThanOrEqual(200);
      seen.push(...body.items);
      if (body.items.length === 0 || seen.length >= body.total) break;
    }
    expect(seen).toEqual(fixture);
  });

  it("rejects a page size above the cap", async () => {
    expect((await get(storeMetricsGET, "?limit=201")).status).toBe(422);
  });

  it("rejects an inverted range", async () => {
    const r = await get(storeMetricsGET, "?start_date=2025-02-01&end_date=2025-01-01");
    expect(r.status).toBe(400);
  });
});

describe("offline department-metrics", () => {
  const fixture = loadDepartmentMetricsFixture().items;

  it("filters on store_id and department_id together", async () => {
    const { body } = await get(departmentMetricsGET, `?${IN_COPY}&store_id=2&department_id=5&limit=200`);
    const expected = fixture.filter((r) => r.store_id === 2 && r.department_id === 5);
    expect(body.total).toBe(expected.length);
    expect(body.items).toEqual(expected.slice(0, 200));
  });

  it("serves a different page for a different offset", async () => {
    const a = await get(departmentMetricsGET, `?${IN_COPY}&limit=3&offset=0`);
    const b = await get(departmentMetricsGET, `?${IN_COPY}&limit=3&offset=3`);
    expect(a.body.items).toEqual(fixture.slice(0, 3));
    expect(b.body.items).toEqual(fixture.slice(3, 6));
    expect(b.body.offset).toBe(3);
  });
});

describe("offline anomalies", () => {
  const fixture = loadAnomaliesFixture().items;

  it("filters on severity_level, rule_id and store_id", async () => {
    const rule = fixture[0].rule_id;
    const { body } = await get(anomaliesGET, `?rule_id=${rule}&store_id=${fixture[0].store_id}&limit=200`);
    const expected = fixture.filter(
      (r) => r.rule_id === rule && r.store_id === fixture[0].store_id,
    );
    expect(body.total).toBe(expected.length);
    expect(body.items).toEqual(expected);
  });

  it("rejects a severity level the API does not list", async () => {
    expect((await get(anomaliesGET, "?severity_level=fatal")).status).toBe(422);
  });
});

describe("offline dim-stores", () => {
  it("is not paginated and still returns every store", async () => {
    const { body } = await get(dimStoresGET, "?limit=1");
    expect(body).toEqual(loadDimStoresFixture());
  });
});
