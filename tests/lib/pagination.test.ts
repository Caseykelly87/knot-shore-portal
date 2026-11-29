import { describe, it, expect, afterEach, vi } from "vitest";

import { fetchPaginated } from "@/lib/pagination";

/**
 * fetchPaginated walks an offset-paginated envelope. The next offset
 * must follow the rows actually received, not the page size asked for:
 * a server that returns fewer rows than requested on a page would
 * otherwise have the rows in between skipped silently.
 */

function serveRows(rows: number[], maxPerPage: number) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      calls.push(input);
      const url = new URL(input);
      const limit = Math.min(Number(url.searchParams.get("limit")), maxPerPage);
      const offset = Number(url.searchParams.get("offset"));
      const items = rows.slice(offset, offset + limit);
      return new Response(JSON.stringify({ total: rows.length, limit, offset, items }), {
        status: 200,
      });
    }),
  );
  return calls;
}

describe("fetchPaginated", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("collects every row across full pages", async () => {
    const rows = Array.from({ length: 450 }, (_, i) => i);
    const calls = serveRows(rows, 200);
    const env = await fetchPaginated<number>("http://api.test", "/api/anomalies");
    expect(env.items).toEqual(rows);
    expect(calls).toHaveLength(3);
  });

  it("does not skip rows when the server returns short pages", async () => {
    const rows = Array.from({ length: 250 }, (_, i) => i);
    serveRows(rows, 120);
    const env = await fetchPaginated<number>("http://api.test", "/api/anomalies");
    expect(env.items).toEqual(rows);
  });

  it("throws on an error status rather than returning a partial set", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    await expect(fetchPaginated("http://api.test", "/api/anomalies")).rejects.toThrow(/503/);
  });
});
