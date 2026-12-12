import { KPICard } from "@/components/dashboard/KPICard";
import { formatCurrency, formatCount, formatPercentOrBlank } from "@/lib/formatters";

interface StoreKPICardsProps {
  periodLabel: string;
  totalSales: number;
  totalTransactions: number;
  activeExceptions: number;
  avgLaborCostPct: number | null;
}

export function StoreKPICards({
  periodLabel,
  totalSales,
  totalTransactions,
  activeExceptions,
  avgLaborCostPct,
}: StoreKPICardsProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      <KPICard
        label="Total Sales"
        value={formatCurrency(totalSales)}
        helperText={periodLabel}
        accent="kelp-green"
      />
      <KPICard
        label="Total Transactions"
        value={formatCount(totalTransactions)}
        helperText={periodLabel}
        accent="sea-glass"
      />
      <KPICard
        label="Active Exceptions"
        value={formatCount(activeExceptions)}
        helperText="All flags at this store, whole data window"
        accent="shore-rust"
      />
      <KPICard
        label="Avg Labor Cost Pct"
        value={formatPercentOrBlank(avgLaborCostPct)}
        helperText={`Daily average, ${periodLabel}`}
        accent="deep-navy"
      />
    </div>
  );
}
