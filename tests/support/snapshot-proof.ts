/**
 * Helpers for the proofs that an API snapshot gives a page the same view
 * as the offline shaper it replaces, run on the bundled row fixtures.
 *
 * The shaper sums floats; the API sums exact decimals and rounds money
 * to 2 places and ratios to 6, half away from zero. A shaper figure is
 * therefore rounded the same way before the comparison, from its value
 * to 15 significant digits so the float noise of a long sum cannot tip
 * a rounding. Every other number (counts, ids) must be equal as it is.
 *
 * A proportional change between two periods is not in the API's answer:
 * the page computes it, online as well, from the rounded period figures.
 * It is compared as the page shows it, a percentage to one decimal.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

const SNAPSHOTS = path.resolve(__dirname, "../../fixtures/api-snapshots");

export function readSnapshot<T>(relative: string): T {
  return JSON.parse(readFileSync(path.join(SNAPSHOTS, relative), "utf8")) as T;
}

/** Rounds half away from zero to `places` decimals, working on the decimal digits. */
export function roundHalfAway(value: number, places: number): number {
  const sign = value < 0 ? "-" : "";
  const digits = Number(Math.abs(value).toPrecision(15)).toFixed(places + 3);
  const [whole, fraction] = digits.split(".");
  let scaled = BigInt(whole + fraction.slice(0, places));
  if (Number(fraction[places]) >= 5) scaled += BigInt(1);
  const text = scaled.toString().padStart(places + 1, "0");
  const cut = text.length - places;
  return Number(`${sign}${text.slice(0, cut)}${places > 0 ? "." + text.slice(cut) : ""}`);
}

/** How a change between periods is shown on the page ("+1.2%"). */
export function asDisplayedChange(value: number): string {
  const pct = value * 100;
  return `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`;
}

/**
 * Decimal places for a numeric field at `path`, "change" for a
 * proportional change, or null when it must match exactly.
 */
export type Precision = (path: string) => number | "change" | null;

/** Rounds every number in `value` that `precision` assigns places to. */
export function rounded<T>(value: T, precision: Precision, at = ""): T {
  if (typeof value === "number") {
    const places = precision(at);
    if (places === "change") return asDisplayedChange(value) as T;
    return (places === null ? value : roundHalfAway(value, places)) as T;
  }
  if (Array.isArray(value)) return value.map((v, i) => rounded(v, precision, `${at}[${i}]`)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) {
      out[key] = rounded(inner, precision, at ? `${at}.${key}` : key);
    }
    return out as T;
  }
  return value;
}

/** The last field name in a path such as "topStores[0].totalSales". */
export function field(pathText: string): string {
  const parts = pathText.replace(/\[\d+\]/g, "").split(".");
  return parts[parts.length - 1];
}
