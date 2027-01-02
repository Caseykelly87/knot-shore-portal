// @vitest-environment node
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import tw from "tailwindcss/colors";
import config from "@/tailwind.config";

/**
 * jsdom cannot measure colour contrast, so this checks the colours
 * themselves: each text colour the portal uses on each background it
 * sits on reaches 4.5:1 (WCAG 1.4.3), and focus rings and form field
 * borders reach 3:1 (1.4.11). Colours come from app/globals.css and
 * tailwind.config.ts, so changing a token re-runs the check.
 */

type RGB = [number, number, number];
const ROOT = path.resolve(__dirname, "../..");
const css = readFileSync(path.join(ROOT, "app/globals.css"), "utf8");

function hslVar(name: string): RGB {
  const m = css.match(new RegExp(`--${name}:\\s*([\\d.]+)\\s+([\\d.]+)%\\s+([\\d.]+)%`));
  if (!m) throw new Error(`no --${name} in globals.css`);
  const [h, s, l] = [Number(m[1]) / 360, Number(m[2]) / 100, Number(m[3]) / 100];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const ch = (t: number) => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return [ch(h + 1 / 3), ch(h), ch(h - 1 / 3)];
}
function hex(value: string): RGB {
  const v = value.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255) as RGB;
}
/** fg at opacity alpha over bg, as a translucent Tailwind colour draws. */
function over(fg: RGB, bg: RGB, alpha: number): RGB {
  return fg.map((c, i) => c * alpha + bg[i] * (1 - alpha)) as RGB;
}
function luminance(c: RGB): number {
  const lin = (x: number) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
}
export function contrast(a: RGB, b: RGB): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

const colors = config.theme!.extend!.colors as Record<string, Record<string, string>>;
const brand = (k: string) => hex(colors.brand[k]);
const severity = (k: string) => hex(colors.severity[k]);

const page = hslVar("background");
const card = hslVar("card");
const muted = hslVar("muted");
const foreground = hslVar("foreground");
const mutedForeground = hslVar("muted-foreground");
const ring = hslVar("ring");
const input = hslVar("input");
const navy = brand("deep-navy");

const TEXT: Array<[string, RGB, RGB]> = [
  ["foreground on page", foreground, page],
  ["muted-foreground on page", mutedForeground, page],
  ["muted-foreground on card", mutedForeground, card],
  ["muted-foreground on muted", mutedForeground, muted],
  ["deep-navy on page", navy, page],
  ["kelp-green on card", brand("kelp-green"), card],
  ["kelp-green on page", brand("kelp-green"), page],
  ["kelp-green on kelp-green/10 (resolved badge, live badge)", brand("kelp-green"), over(brand("kelp-green"), card, 0.1)],
  ["salt-white on header", brand("salt-white"), navy],
  ["salt-white/70 on header (nav links)", over(brand("salt-white"), navy, 0.7), navy],
  ["sea-glass on header (Portal label)", brand("sea-glass"), navy],
  ["critical-strong on card (KPI down, errors)", severity("critical-strong"), card],
  ["critical-strong on critical/10", severity("critical-strong"), over(severity("critical"), card, 0.1)],
  ["warning-strong on warning/10 over page (mode badge)", severity("warning-strong"), over(severity("warning"), page, 0.1)],
  ["warning-strong on warning/15", severity("warning-strong"), over(severity("warning"), card, 0.15)],
  ["info-strong on info/15", severity("info-strong"), over(severity("info"), card, 0.15)],
  ["amber-800 on amber-500/10 over page (detection-quality labels)", hex(tw.amber[800]), over(hex(tw.amber[500]), page, 0.1)],
  ["emerald-800 on emerald-500/10 over page", hex(tw.emerald[800]), over(hex(tw.emerald[500]), page, 0.1)],
  ["amber-900 on amber-50 (stale change notice)", hex(tw.amber[900]), hex(tw.amber[50])],
  ["red-700 on card (pipeline failures)", hex(tw.red[700]), card],
  ["blue-700 on blue-50 (API method labels)", hex(tw.blue[700]), hex(tw.blue[50])],
];

const NON_TEXT: Array<[string, RGB, RGB]> = [
  ["focus ring on card", ring, card],
  ["focus ring on page", ring, page],
  ["kelp-green focus ring on card", brand("kelp-green"), card],
  ["salt-white focus outline on header", brand("salt-white"), navy],
  ["form field border on card", input, card],
  ["form field border on page", input, page],
];

describe("colour contrast", () => {
  it.each(TEXT)("%s reaches 4.5:1", (_name, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(NON_TEXT)("%s reaches 3:1", (_name, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
  });
});

/** Text colours that measured under 4.5:1 where the portal used them. */
const TOO_FAINT: Array<[RegExp, string]> = [
  [/\btext-brand-sea-glass\b/, "sea glass is 2.6:1 on white; only the dark header may use it"],
  [/\btext-brand-shore-rust\b/, "shore rust is 4.3:1 on white; use text-severity-critical-strong"],
  [/\btext-muted-foreground\/\d+/, "a faded muted-foreground drops under 4.5:1"],
  [/\btext-(amber|emerald)-700\b/, "the 700 shades are under 4.5:1 on their tinted panels; use 800"],
  [/\bfocus(-visible)?:(ring|outline)-brand-sea-glass\b/, "a sea glass focus ring is 2.6:1 on white"],
];
const ALLOWED: Record<string, RegExp> = {
  // The header's "Portal" label sits on deep navy, where sea glass is 5.6:1.
  "components/TopNav.tsx": /\btext-brand-sea-glass\b/,
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(tsx|ts)$/.test(name) ? [full] : [];
  });
}

describe("no text colour known to fail contrast is used", () => {
  const files = ["app", "components"].flatMap((d) => sourceFiles(path.join(ROOT, d)));
  it.each(TOO_FAINT)("%s", (pattern, why) => {
    const offenders = files
      .map((f) => path.relative(ROOT, f).split(path.sep).join("/"))
      .filter((rel) => pattern.test(readFileSync(path.join(ROOT, rel), "utf8")))
      .filter((rel) => !(ALLOWED[rel] && ALLOWED[rel].source === pattern.source));
    expect(offenders, why).toEqual([]);
  });
});
