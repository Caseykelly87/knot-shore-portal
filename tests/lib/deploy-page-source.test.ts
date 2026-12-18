import { describe, it, expect } from "vitest";
import { describeSources, pageVerdict, readPageSources } from "@/lib/deploy/page-source";

const LINE = (source: string, through: string) =>
  `<div data-testid="data-freshness" data-source="${source}" data-through="${through}" data-stale="false" class="flex">`;

describe("readPageSources", () => {
  it("reads data-source and data-through from the freshness element", () => {
    const html = `<main><h1>Stores</h1>${LINE("database", "2026-12-17")}<span>Source</span></div></main>`;
    expect(readPageSources(html)).toEqual([{ source: "database", through: "2026-12-17" }]);
  });

  it("reads every element, in order, whatever the attribute order", () => {
    const html = `${LINE("database", "2026-12-17")}<p data-through="2025-12-31" class="x" data-source="portal-fixture">`;
    expect(readPageSources(html)).toEqual([
      { source: "database", through: "2026-12-17" },
      { source: "portal-fixture", through: "2025-12-31" },
    ]);
  });

  it("finds nothing on a page without data", () => {
    expect(readPageSources("<main><h1>About</h1><p data-testid='x'>text</p></main>")).toEqual([]);
  });

  it("reads an element with no data-through as an empty date", () => {
    expect(readPageSources('<div data-source="database">')).toEqual([{ source: "database", through: "" }]);
  });
});

describe("pageVerdict", () => {
  it("is database only when every element says the database", () => {
    expect(pageVerdict([{ source: "database", through: "2026-12-17" }])).toBe("database");
    expect(
      pageVerdict([
        { source: "database", through: "2026-12-17" },
        { source: "api-fixture", through: "2026-12-17" },
      ]),
    ).toBe("fixture");
  });

  it("counts both kinds of fixture as fixture", () => {
    expect(pageVerdict([{ source: "portal-fixture", through: "2025-12-31" }])).toBe("fixture");
    expect(pageVerdict([{ source: "api-fixture", through: "2025-12-31" }])).toBe("fixture");
  });

  it("is unmarked for a page with no element", () => {
    expect(pageVerdict([])).toBe("unmarked");
  });
});

describe("describeSources", () => {
  it("names each source and date once", () => {
    expect(
      describeSources([
        { source: "portal-fixture", through: "2025-12-31" },
        { source: "portal-fixture", through: "2025-12-31" },
      ]),
    ).toBe("portal-fixture through 2025-12-31");
  });

  it("says when there is nothing to describe", () => {
    expect(describeSources([])).toBe("no element with data-source");
    expect(describeSources([{ source: "", through: "" }])).toBe("no source through no date");
  });
});
