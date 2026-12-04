import { describe, it, expect } from "vitest";
import {
  SNAPSHOT_DATA_THROUGH,
  loadDashboardSnapshot,
  loadDepartmentSnapshot,
  loadDepartmentsSnapshot,
  loadExceptionsSnapshot,
  loadStoreSnapshot,
  loadStoresSnapshot,
} from "@/lib/api-snapshots";
import { NotFoundError } from "@/lib/errors";
import manifest from "@/fixtures/api-snapshots/manifest.json";

describe("API snapshot loaders", () => {
  it("dates the snapshots by the end of their data window", () => {
    expect(SNAPSHOT_DATA_THROUGH).toBe(manifest.data_window.end);
  });

  it("loads the index responses", async () => {
    expect((await loadDashboardSnapshot()).window).toEqual(manifest.data_window);
    expect((await loadStoresSnapshot()).stores.map((s) => s.store_id)).toEqual(manifest.store_ids);
    expect((await loadDepartmentsSnapshot()).departments.map((d) => d.department_id)).toEqual(
      manifest.department_ids,
    );
    expect((await loadExceptionsSnapshot()).items.length).toBeGreaterThan(0);
  });

  // One case per file: each dynamic import is transformed on first use, and
  // loading all of them in one case can pass the default timeout on a slow
  // machine. Separate cases also name the file that fails.
  it.each(manifest.store_ids)("loads the drilldown of store %i", async (id) => {
    expect((await loadStoreSnapshot(id)).store.store_id).toBe(id);
  });

  it.each(manifest.department_ids)("loads the drilldown of department %i", async (id) => {
    expect((await loadDepartmentSnapshot(id)).department_id).toBe(id);
  });

  it("answers not found for an id the snapshots do not have", async () => {
    const missingStore = Math.max(...manifest.store_ids) + 1;
    const missingDepartment = Math.max(...manifest.department_ids) + 1;
    await expect(loadStoreSnapshot(missingStore)).rejects.toBeInstanceOf(NotFoundError);
    await expect(loadDepartmentSnapshot(missingDepartment)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("never carries the API's envelope", async () => {
    const dashboard = (await loadDashboardSnapshot()) as Record<string, unknown>;
    expect(dashboard).not.toHaveProperty("freshness");
    expect(dashboard).not.toHaveProperty("served_from");
  });
});
