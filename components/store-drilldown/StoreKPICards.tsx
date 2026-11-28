import { KPICard } from "@/components/dashboard/KPICard";
import { formatCurrency, formatCount, formatPercent } from "@/lib/formatters";

interface StoreKPICardsProps {
  year: number;
  totalSales: number;
  totalTransactions: number;
  activeExceptions: number;
  avgLaborCostPct: number;
}

export function StoreKPICards({
  year,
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
        helperText={`Calendar ${year}`}
        accent="kelp-green"
      />
      <KPICard
        label="Total Transactions"
        value={formatCount(totalTransactions)}
        helperText={`Calendar ${year}`}
        accent="sea-glass"
      />
      <KPICard
        label="Active Exceptions"
        value={formatCount(activeExceptions)}
        helperText="All flags at this store, both years"
        accent="shore-rust"
      />
      <KPICard
        label="Avg Labor Cost Pct"
        value={formatPercent(avgLaborCostPct)}
        helperText={`Daily average, ${year}`}
        accent="deep-navy"
      />
    </div>
  );
}
