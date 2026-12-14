import { Link } from "react-router-dom";
import styles from "./NewWorkspaceEmpty.module.css";

/**
 * Shown when a workspace has no clients or connections yet (a brand-new
 * workspace): one warm line, then the three plain steps to a first scan.
 * Only the first step is an action — the rest arrive in order after it.
 */
export function NewWorkspaceEmpty() {
  return (
    <section className={styles.empty} aria-labelledby="new-workspace-empty">
      <h1 id="new-workspace-empty" className={styles.title}>
        Nothing here yet
      </h1>
      <ol className={styles.steps}>
        <li>
          <Link className={styles.primary} to="/onboarding/client">
            Add a client
          </Link>
        </li>
        <li>Connect a platform</li>
        <li>Run your first scan</li>
      </ol>
    </section>
  );
}
