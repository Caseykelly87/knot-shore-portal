import { describe, it, expect, afterEach, vi } from "vitest";
import { fetchDashboardData } from "@/lib/dashboard-data";
import { fetchStoresIndexData } from "@/lib/stores-index-data";
import { fetchStoreData } from "@/lib/store-data";
import { fetchDepartmentsIndexData } from "@/lib/departments-index-data";
import { fetchDepartmentData } from "@/lib/department-data";
import { fetchExceptionsData } from "@/lib/exceptions-data-server";

/**
 * Opt-in check against a running economic-data-api serving the frozen
 * window (fixture mode, or a database loaded with the same files):
 *
 *   PARITY_API_BASE_URL=http://127.0.0.1:8000 pnpm vitest run tests/contract/live-api-parity.test.ts
 *
 * Every page's view model built online from the API's summaries must
 * equal the one built offline from the portal's fixtures, apart from the
 * source line and the API's rounding (money to 2 decimals, ratios to 6).
 * Deltas computed from rounded ratios (labor cost, revenue share) can
 * differ by a few millionths, far below the one decimal of a percent the
 * cards show, so deltas are compared to 1e-4.
 * Skipped when the variable is not set, so CI does not need an API.
 */

const API = process.env.PARITY_API_BASE_URL;

function close(online: unknown, offline: unknown, path: string): string[] {
  if (typeof online === "number" && typeof offline === "number") {
    const tolerance = path.includes(".kpiDeltas.")
      ? 1e-4
      : Math.abs(offline) < 10
        ? 1e-6
        : 0.005 + 1e-9 * Math.abs(offline);
    return Math.abs(online - offline) <= tolerance ? [] : [`${path}: ${online} vs ${offline}`];
  }
  if (Array.isArray(online) && Array.isArray(offline)) {
    if (online.length !== offline.length) return [`${path}: length ${online.length} vs ${offline.length}`];
    return online.flatMap((v, i) => close(v, offline[i], `${path}[${i}]`));
  }
  if (online && offline && typeof online === "object" && typeof offline === "object") {
    const keys = new Set([...Object.keys(online), ...Object.keys(offline)]);
    return Array.from(keys).flatMap((k) =>
      close((online as Record<string, unknown>)[k], (offline as Record<string, unknown>)[k], `${path}.${k}`),
    );
  }
  return online === offline ? [] : [`${path}: ${JSON.stringify(online)} vs ${JSON.stringify(offline)}`];
}

const PAGES: Array<[string, () => Promise<{ freshness: unknown }>]> = [
  ["dashboard", () => fetchDashboardData()],
  ["stores index", () => fetchStoresIndexData()],
  ...[1, 2, 3, 4, 5, 6, 7, 8].map(
    (id): [string, () => Promise<{ freshness: unknown }>] => [`store ${id}`, () => fetchStoreData(id)],
  ),
  ["departments index", () => fetchDepartmentsIndexData()],
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(
    (id): [string, () => Promise<{ freshness: unknown }>] => [`department ${id}`, () => fetchDepartmentData(id)],
  ),
  ["exceptions", () => fetchExceptionsData()],
];

afterEach(() => vi.unstubAllEnvs());

describe.skipIf(!API)("online view models against offline on the frozen window", () => {
  it.each(PAGES)("%s", async (_name, load) => {
    vi.stubEnv("API_MODE", "online");
    vi.stubEnv("API_BASE_URL", API!);
    const online = await load();
    expect(online.freshness).toMatchObject({ source: expect.stringMatching(/^(database|api-fixture)$/) });

    vi.stubEnv("API_MODE", "offline");
    const offline = await load();

    expect(close({ ...online, freshness: null }, { ...offline, freshness: null }, "")).toEqual([]);
  }, 30_000);
});
