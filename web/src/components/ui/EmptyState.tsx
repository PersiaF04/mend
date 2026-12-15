import styles from "./EmptyState.module.css";

/** Centred "nothing here yet" block: icon slot, title, hint, optional action node. */
export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <section className={styles.state}>
      {icon ? <span className={styles.icon} aria-hidden>{icon}</span> : null}
      <h2 className={styles.title}>{title}</h2>
      {hint ? <p className={styles.hint}>{hint}</p> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </section>
  );
}
