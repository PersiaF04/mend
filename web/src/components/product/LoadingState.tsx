import styles from "./LoadingState.module.css";

/** Calm "working on it" block: three pulsing bars plus a label. */
export function LoadingState({ label = "Working on it…" }: { label?: string }) {
  return (
    <section className={styles.state} role="status" aria-busy="true">
      <div className={styles.bars} aria-hidden="true">
        <span className={styles.bar} />
        <span className={styles.bar} />
        <span className={styles.bar} />
      </div>
      <p className={styles.label}>{label}</p>
    </section>
  );
}
