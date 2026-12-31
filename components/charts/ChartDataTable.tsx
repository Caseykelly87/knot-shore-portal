import type { ReactNode } from "react";

/**
 * The numbers behind a chart, as a table under it, closed until opened.
 * A chart is a picture that a screen reader cannot read and a keyboard
 * cannot reach (its tooltips and bar clicks are mouse only), so each
 * chart is marked as one image whose label points here, and this table
 * gives the same figures, and the same links where a bar opens a page.
 * It renders on the server, so it works without JavaScript.
 */
export interface ChartColumn {
  header: string;
  /** Numbers line up on the right. */
  numeric?: boolean;
}

export function ChartDataTable({
  caption,
  columns,
  rows,
}: {
  /** What the table holds, read out with it, such as "Daily sales, Jan 1, 2026 to Dec 30, 2026". */
  caption: string;
  columns: ChartColumn[];
  rows: Array<{ key: string; cells: ReactNode[] }>;
}) {
  return (
    <details className="mt-3 text-sm" data-testid="chart-data">
      <summary className="cursor-pointer rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        Show the numbers
      </summary>
      <div className="mt-2 max-h-80 overflow-y-auto rounded-md border border-border">
        <table className="w-full">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-card">
            <tr className="border-b border-border">
              {columns.map((c) => (
                <th key={c.header} scope="col" className={`px-3 py-2 font-medium ${c.numeric ? "text-right" : "text-left"}`}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-border last:border-b-0">
                {row.cells.map((cell, i) => (
                  <td key={columns[i]?.header ?? i} className={`px-3 py-1.5 ${columns[i]?.numeric ? "text-right tabular-nums" : ""}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** The label for a chart drawn as one image: its name, and where its numbers are. */
export function chartLabel(title: string): string {
  return `${title} chart. The numbers are in the table below it, under Show the numbers.`;
}
