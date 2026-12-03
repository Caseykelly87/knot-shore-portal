/**
 * Import this module for its side effect, at the top of a test file
 * whose tests run the offline or fallback path of a page loader.
 *
 * The loaders import the fixture JSON lazily, with a dynamic import, so
 * the first test in a file to reach that path also pays for transforming
 * and evaluating the files, the department rows above all (about 12 MB).
 * On a slower machine that one import outlasts the 5 second test timeout,
 * and which test pays depends on the order the files run in. Importing
 * the files statically here moves the cost to collection time, which has
 * no timeout; the loaders' later dynamic imports then resolve from the
 * module cache. tests/api/store-metrics.test.ts does the same for the
 * route handlers.
 */
import "@/fixtures/department-metrics.json";
import "@/fixtures/store-metrics.json";
import "@/fixtures/anomalies.json";
import "@/fixtures/dim-stores.json";
