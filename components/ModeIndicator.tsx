import { getApiMode } from "@/lib/api-mode";

/**
 * The portal's configured mode, shown in the footer of every page. It
 * does not say where a page's data came from: the root layout renders
 * before the page has read its data. Each data page states its own
 * source, data-through date and any fallback with DataFreshness.
 */
export function ModeIndicator() {
  const live = getApiMode() === "online";
  const label = live ? "Live Mode" : "Demo Mode";
  const colorClasses = live
    ? "bg-brand-kelp-green/10 text-brand-kelp-green border-brand-kelp-green/30"
    : "bg-severity-warning/10 text-severity-warning-strong border-severity-warning/30";
  const dotClasses = live ? "bg-brand-kelp-green" : "bg-severity-warning";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${colorClasses}`}
      data-testid="mode-indicator"
      title="Each data page states its own data source"
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dotClasses}`} />
      <span className="sr-only">Portal mode: </span>
      {label}
      <span className="sr-only">. Each data page states its own data source.</span>
    </span>
  );
}
