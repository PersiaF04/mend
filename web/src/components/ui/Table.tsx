import styles from "./Table.module.css";

type Col<T> = { key: keyof T & string; label: string; num?: boolean };

/** Simple data table: horizontal scroll inside a bordered wrap on 390px. */
export function Table<T extends Record<string, React.ReactNode>>({
  cols,
  rows,
  empty = "Nothing here yet",
  onRow,
}: {
  cols: Col<T>[];
  rows: T[];
  empty?: string;
  onRow?: (row: T) => void;
}) {
  return (
    <div className={styles.wrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.key} className={styles.th} scope="col">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((r, i) => (
              <tr
                key={i}
                className={styles.row}
                data-clickable={onRow ? "" : undefined}
                onClick={onRow ? () => onRow(r) : undefined}
              >
                {cols.map((c) => (
                  <td key={c.key} className={[styles.td, c.num ? styles.num : ""].filter(Boolean).join(" ")}>
                    {r[c.key]}
                  </td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td className={styles.empty} colSpan={cols.length}>
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
