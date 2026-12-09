/**
 * The one place a store's trade-area profile gets its label and colours.
 *
 * The profile ids come from the data (the API sends them; the chain file
 * in the simulator defines them). The three built-in profiles have a
 * label and colour here; any other profile the data carries is labelled
 * from its id ("rural-edge" reads "Rural Edge") in neutral colours, so a
 * new profile never renders blank.
 *
 * The class names are full literals so Tailwind finds them in this file
 * (tailwind.config.ts scans lib/).
 */

export interface ProfileStyle {
  label: string;
  /** Tailwind classes for the rounded profile badge. */
  badge: string;
  /** Tailwind class for a card's left accent border. */
  border: string;
  /** CSS colour for chart marks. */
  chartColor: string;
}

const STYLES: Record<string, ProfileStyle> = {
  "suburban-family": {
    label: "Suburban / Family",
    badge: "bg-brand-kelp-green/10 text-brand-kelp-green border-brand-kelp-green/30",
    border: "border-l-brand-kelp-green",
    chartColor: "var(--brand-kelp-green)",
  },
  "urban-dense": {
    label: "Urban / Dense",
    badge: "bg-brand-sea-glass/15 text-brand-deep-navy border-brand-sea-glass/40",
    border: "border-l-brand-sea-glass",
    chartColor: "var(--brand-sea-glass)",
  },
  "value-market": {
    label: "Value Market",
    badge: "bg-severity-warning/15 text-severity-warning-strong border-severity-warning/40",
    border: "border-l-severity-warning",
    chartColor: "var(--severity-warning)",
  },
};

/** The built-in profiles, in the order the chain's profiles file lists them. */
export const KNOWN_PROFILES: readonly string[] = Object.keys(STYLES);

const DEFAULT_STYLE: Omit<ProfileStyle, "label"> = {
  badge: "bg-muted text-muted-foreground border-border",
  border: "border-l-brand-deep-navy",
  chartColor: "var(--brand-deep-navy)",
};

function labelFromId(id: string): string {
  const words = id.split(/[-_\s]+/).filter(Boolean);
  if (words.length === 0) return "Unknown";
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

export function profileStyle(profile: string): ProfileStyle {
  return STYLES[profile] ?? { ...DEFAULT_STYLE, label: labelFromId(profile) };
}

export function profileLabel(profile: string): string {
  return profileStyle(profile).label;
}
