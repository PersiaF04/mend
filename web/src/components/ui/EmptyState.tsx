import type { ReactNode } from "react";
import styles from "./EmptyState.module.css";

/** Empty state that says what to do next; action is the page's one primary button. */
export function EmptyState({ title, next, action }: { title: string; next: string; action?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <p className={styles.title}>{title}</p>
      <p className={styles.next}>{next}</p>
      {action}
    </div>
  );
}
