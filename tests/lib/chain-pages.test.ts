import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  CHAIN_IDS_FILE,
  WARM_PAGES_FILE,
  chainIdsSource,
  readChainIds,
  warmPagesSource,
  warmPaths,
} from "../../scripts/generate-chain-pages";
import { DEPARTMENT_IDS, STORE_IDS } from "@/lib/generated/chain-ids";
import { PAGES_TO_WARM } from "@/lib/warm-pages";
import manifest from "@/fixtures/api-snapshots/manifest.json";

/**
 * The store and department ids and the warm list are written from the
 * API snapshots by scripts/generate-chain-pages.ts. A snapshot refresh
 * that adds or drops a store must regenerate both, or this fails.
 */
const committed = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");

describe("ids and warm list generated from the snapshots", () => {
  it("takes the ids from the stores and departments snapshots", () => {
    expect(readChainIds()).toEqual({ storeIds: manifest.store_ids, departmentIds: manifest.department_ids });
  });

  it("has committed what the script writes", () => {
    const ids = readChainIds();
    expect(committed(CHAIN_IDS_FILE)).toBe(chainIdsSource(ids));
    expect(committed(WARM_PAGES_FILE)).toBe(warmPagesSource(ids));
  });

  it("exports the ids the snapshots hold", () => {
    expect([...STORE_IDS]).toEqual(manifest.store_ids);
    expect([...DEPARTMENT_IDS]).toEqual(manifest.department_ids);
  });

  it("keeps the literal warm list equal to the list derived from the ids", () => {
    expect([...PAGES_TO_WARM]).toEqual(
      warmPaths({ storeIds: [...STORE_IDS], departmentIds: [...DEPARTMENT_IDS] }),
    );
  });
});
