import styles from "./Skeleton.module.css";

/** Loading placeholder matching a block's final footprint — no layout shift. */
export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} style={{ width: `${100 - i * 18}%` }} />
      ))}
    </div>
  );
}
