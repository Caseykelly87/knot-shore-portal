import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

/**
 * fixtures/api-snapshots holds the API's /summary/* responses as written
 * by economic-data-api's scripts/export_summary_snapshots.py, with the
 * manifest it writes next to them. Offline mode serves these bytes, and
 * the platform compares the manifest with a fresh export from its own
 * stack, so a file edited by hand, added or left out must fail here.
 */

const ROOT = path.resolve(__dirname, "../../fixtures/api-snapshots");

interface ManifestFile {
  path: string;
  request: string;
  bytes: number;
  sha256: string;
}

interface Manifest {
  format: number;
  data_window: { start: string; end: string };
  store_ids: number[];
  department_ids: number[];
  files: ManifestFile[];
}

const manifest = JSON.parse(readFileSync(path.join(ROOT, "manifest.json"), "utf8")) as Manifest;

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });
}

function readSnapshot<T>(relative: string): T {
  return JSON.parse(readFileSync(path.join(ROOT, relative), "utf8")) as T;
}

describe("API snapshots", () => {
  it("is a format the portal reads", () => {
    expect(manifest.format).toBe(1);
  });

  it("lists every file in the folder, and nothing else", () => {
    const onDisk = filesUnder(ROOT)
      .map((f) => path.relative(ROOT, f).split(path.sep).join("/"))
      .filter((f) => f !== "manifest.json")
      .sort();
    expect(manifest.files.map((f) => f.path).sort()).toEqual(onDisk);
  });

  it("matches each file's size and SHA-256", () => {
    for (const file of manifest.files) {
      const bytes = readFileSync(path.join(ROOT, file.path));
      expect({ path: file.path, bytes: bytes.length }).toEqual({ path: file.path, bytes: file.bytes });
      expect({ path: file.path, sha256: createHash("sha256").update(bytes).digest("hex") }).toEqual({
        path: file.path,
        sha256: file.sha256,
      });
    }
  });

  it("stores each response at the path its request names", () => {
    for (const file of manifest.files) {
      expect(file.path).toBe(`${file.request.slice(1)}.json`);
    }
  });

  it("has the store and department ids of the stores and departments responses", () => {
    const stores = readSnapshot<{ stores: Array<{ store_id: number }> }>("summary/stores.json");
    const departments = readSnapshot<{ departments: Array<{ department_id: number }> }>(
      "summary/departments.json",
    );
    expect(manifest.store_ids).toEqual(stores.stores.map((s) => s.store_id).sort((a, b) => a - b));
    expect(manifest.department_ids).toEqual(
      departments.departments.map((d) => d.department_id).sort((a, b) => a - b),
    );
  });

  it("has a drilldown response for every store and department id", () => {
    const requests = new Set(manifest.files.map((f) => f.request));
    for (const id of manifest.store_ids) expect(requests).toContain(`/summary/stores/${id}`);
    for (const id of manifest.department_ids) expect(requests).toContain(`/summary/departments/${id}`);
  });

  it("holds responses without the API's freshness block or served_from", () => {
    for (const file of manifest.files) {
      const body = readSnapshot<Record<string, unknown>>(file.path);
      expect(Object.keys(body)).not.toContain("freshness");
      expect(Object.keys(body)).not.toContain("served_from");
    }
  });
});
