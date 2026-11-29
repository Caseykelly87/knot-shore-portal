/**
 * Department rows as the API serves them include deliberate exact
 * duplicates: the sim injects duplicate_row anomalies (a department row
 * repeated with identical values on the same store-day), and the ETL
 * keeps them so detection can be measured on them. Any view that sums
 * department rows drops those copies first, or it counts that
 * department twice on those store-days.
 *
 * Only rows identical in every field are dropped. Two rows that share
 * a (date, store_id, department_id) key but differ in a value are both
 * kept: that is not a copy, and the portal has no basis to pick one.
 */

export interface DepartmentRowFields {
  date: string;
  store_id: number;
  department_id: number;
  net_sales: number;
  transactions: number;
  units_sold: number;
  gross_margin_pct: number;
}

export function dropExactDuplicateRows<T extends DepartmentRowFields>(rows: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const r of rows) {
    const key = [
      r.date,
      r.store_id,
      r.department_id,
      r.net_sales,
      r.transactions,
      r.units_sold,
      r.gross_margin_pct,
    ].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}
