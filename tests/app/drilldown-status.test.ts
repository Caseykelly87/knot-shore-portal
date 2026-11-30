import { existsSync } from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

// A loading.tsx wraps the page in a Suspense boundary, so the response
// starts streaming with a 200 before the page can call notFound(). The
// drilldowns need an unknown id to answer 404, so neither the route
// segment nor any folder above it may define a loading boundary.
const APP = path.resolve(__dirname, "../../app");

function foldersFromRouteToRoot(route: string): string[] {
  const folders: string[] = [];
  let dir = path.join(APP, route);
  while (dir.length >= APP.length) {
    folders.push(dir);
    dir = path.dirname(dir);
  }
  return folders;
}

describe.each(["stores/[id]", "departments/[id]"])(
  "%s answers an unknown id with a real 404",
  (route) => {
    it("has a page and a not-found view", () => {
      expect(existsSync(path.join(APP, route, "page.tsx"))).toBe(true);
      expect(existsSync(path.join(APP, route, "not-found.tsx"))).toBe(true);
    });

    it("has no loading boundary on the route or any parent folder", () => {
      const offenders = foldersFromRouteToRoot(route).filter((dir) =>
        existsSync(path.join(dir, "loading.tsx")),
      );
      expect(offenders).toEqual([]);
    });
  },
);
