import type { ReactNode } from "react";
import styles from "./Table.module.css";

type Col<Row> = { key: string; head: string; cell: (row: Row) => ReactNode };

/** Plain data table that collapses to stacked cards under 700px. */
export function Table<Row extends { id: string }>({ cols, rows, label }: { cols: Col<Row>[]; rows: Row[]; label: string }) {
  return (
    <table className={styles.table} aria-label={label}>
      <thead>
        <tr>{cols.map((c) => <th key={c.key}>{c.head}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            {cols.map((c) => (
              <td key={c.key} data-th={c.head}>{c.cell(row)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
