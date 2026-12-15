import { useId } from "react";
import { Link } from "react-router-dom";
import styles from "./EmptyState.module.css";

/** Centred "nothing here yet" block, with an optional next step — the same
 * shape as NewWorkspaceEmpty (named section, one warm line, one clear action).
 * `level` raises the title to h1 when the state is the whole page (e.g. 404). */
export function EmptyState({
  title,
  hint,
  action,
  level = 2,
}: {
  title: string;
  hint: string;
  action?: { label: string; to: string };
  level?: 1 | 2;
}) {
  const titleId = useId();
  const Title = level === 1 ? "h1" : "h2";
  return (
    <section className={styles.state} aria-labelledby={titleId}>
      <Title id={titleId} className={styles.title}>
        {title}
      </Title>
      <p className={styles.hint}>{hint}</p>
      {action ? (
        <Link className={styles.action} to={action.to}>
          {action.label}
        </Link>
      ) : null}
    </section>
  );
}
