import { describe, it, expect } from "vitest";
import { KNOWN_PROFILES, profileStyle } from "@/lib/profiles";

describe("profileStyle", () => {
  it("names and colours the three built-in profiles", () => {
    expect(profileStyle("suburban-family").label).toBe("Suburban / Family");
    expect(profileStyle("urban-dense").label).toBe("Urban / Dense");
    expect(profileStyle("value-market").label).toBe("Value Market");
    expect(profileStyle("suburban-family").chartColor).toBe("var(--brand-kelp-green)");
    expect(profileStyle("urban-dense").border).toBe("border-l-brand-sea-glass");
  });

  it("gives each built-in profile its own colour, so a chart can tell them apart", () => {
    const colours = KNOWN_PROFILES.map((p) => profileStyle(p).chartColor);
    expect(new Set(colours).size).toBe(KNOWN_PROFILES.length);
  });

  it("still labels and colours a profile the data adds later", () => {
    const style = profileStyle("rural-edge");
    expect(style.label).toBe("Rural Edge");
    expect(style.badge).toContain("bg-muted");
    expect(style.border).toBe("border-l-brand-deep-navy");
    expect(style.chartColor).toBe("var(--brand-deep-navy)");
  });

  it("does not break on an empty or odd id", () => {
    expect(profileStyle("").label).toBe("Unknown");
    expect(profileStyle("value--market_x").label).toBe("Value Market X");
  });
});
