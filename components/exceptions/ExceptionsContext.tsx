import Link from "next/link";
import { flagRate } from "@/lib/exceptions-data";
import { countWord, formatCount } from "@/lib/formatters";
import { RULE_CATALOG } from "@/lib/rule-catalog";

/**
 * A short note above the exceptions table for a first-time reader: the
 * data is simulated, most structural and margin flags are faults the
 * simulator plants on purpose for the rules to catch, and the count is
 * put in proportion to the store-days it covers.
 */

const rules = Object.values(RULE_CATALOG);
const departmentRules = rules.filter((r) => r.grain === "department").length;
const valueRules = rules.length - departmentRules;

const oneDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

interface ExceptionsContextProps {
  totalFlags: number;
  storeDays: number | null;
  windowStart: string | null;
  windowEnd: string | null;
}

export function ExceptionsContext({ totalFlags, storeDays, windowStart, windowEnd }: ExceptionsContextProps) {
  const rate = flagRate(totalFlags, storeDays);
  const span = windowStart && windowEnd ? `, ${windowStart} to ${windowEnd}` : "";
  return (
    <section
      data-testid="exceptions-context"
      aria-label="What these flags are"
      className="rounded-md border bg-muted/40 px-4 py-3 text-sm text-muted-foreground space-y-2 max-w-4xl"
    >
      <p>
        <strong className="text-foreground">What these rows are.</strong> The data is simulated,
        and the simulator plants known faults on purpose in about one store-day in twenty: a
        department row dropped or repeated, department sales that do not add up to the store
        total, or a department whose cost of goods is set to 5% of its sales (a 95% margin) or
        above its sales (a negative margin). {capitalize(countWord(departmentRules))} of the
        detection rules exist to catch those. The other {countWord(valueRules)} watch sales,
        labor, basket size and transactions, and flag ordinary days at the edges of normal
        variation. A row here is a flag to review, not a sign that a store is broken. Recall and
        false-positive figures are on{" "}
        <Link href="/about/detection-quality" className="underline hover:text-foreground">
          Detection quality
        </Link>
        .
      </p>
      {rate ? (
        <p data-testid="exceptions-rate">
          {formatCount(totalFlags)} flags over {formatCount(rate.storeDays)} store-days (each store
          counted from the day it opened{span}): {oneDecimal.format(rate.per100)} per 100
          store-days.
        </p>
      ) : null}
    </section>
  );
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}
