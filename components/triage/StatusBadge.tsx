import { CircleDot, CircleCheck, CircleMinus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { statusLabel } from "@/lib/triage-query";

/**
 * A flag's triage status. The label is always written out and each
 * status has its own icon, so the status never depends on colour alone.
 */
const STYLES: Record<string, { icon: typeof CircleDot; className: string }> = {
  open: { icon: CircleDot, className: "border-severity-critical/40 text-severity-critical-strong bg-severity-critical/10" },
  investigating: { icon: Search, className: "border-severity-warning/50 text-severity-warning-strong bg-severity-warning/15" },
  resolved: { icon: CircleCheck, className: "border-brand-kelp-green/40 text-brand-kelp-green bg-brand-kelp-green/10" },
  not_an_issue: { icon: CircleMinus, className: "border-border text-muted-foreground bg-muted" },
};

export function StatusBadge({ status }: { status: string }) {
  const style = STYLES[status] ?? STYLES.not_an_issue;
  const Icon = style.icon;
  return (
    <span
      data-testid="triage-status"
      data-status={status}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        style.className,
      )}
    >
      <Icon aria-hidden="true" className="h-3 w-3" />
      {statusLabel(status)}
    </span>
  );
}
