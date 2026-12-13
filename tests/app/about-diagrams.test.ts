import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

/**
 * The Mermaid diagrams in the about pages. A node id given a label twice
 * is one node to Mermaid: the second label replaces the first and every
 * edge to either lands on it, which drew the API's request diagram as a
 * loop with no client box.
 */

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const DIAGRAMS = filesUnder(join("app", "about"))
  .filter((f) => f.endsWith(".tsx"))
  .flatMap((file) =>
    Array.from(readFileSync(file, "utf8").matchAll(/`\s*\n?\s*(graph (?:LR|TD|TB|RL|BT)[\s\S]*?)`/g)).map((m) => ({
      file,
      source: m[1],
    })),
  );

/** Ids defined with a label: A[..], A{..}, A(..), A[(..)], A((..)). */
function labelledIds(source: string): string[] {
  return Array.from(source.matchAll(/(?:^|[\s>|-])([A-Za-z][\w]*)\s*(?:\[|\{|\()/gm)).map((m) => m[1]);
}

describe("about-page diagrams", () => {
  it("are found", () => {
    expect(DIAGRAMS.length).toBeGreaterThan(3);
  });

  it("label each node id once", () => {
    const duplicates = DIAGRAMS.flatMap(({ file, source }) => {
      const ids = labelledIds(source);
      return Array.from(new Set(ids.filter((id, i) => ids.indexOf(id) !== i))).map((id) => `${file}: ${id}`);
    });
    expect(duplicates).toEqual([]);
  });

  it("catch the duplicate that broke the API's request diagram", () => {
    const ids = labelledIds("graph LR\n  C[Client request] --> R\n  M --> C[summary result cached]\n");
    expect(ids.filter((id) => id === "C")).toHaveLength(2);
  });
});
