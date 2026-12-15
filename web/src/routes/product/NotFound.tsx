import { Link } from "react-router-dom";
import styles from "./NotFound.module.css";

/**
 * 404 — a designed dead end: the snapped thread says what happened in the
 * product's own language, then two routes back (Home, the clients list).
 * The h1 keeps heading order; the torn edge matches ErrorState.
 */
export function NotFound() {
  return (
    <section className={styles.state} aria-labelledby="not-found-title">
      <svg className={styles.thread} viewBox="0 0 120 16" aria-hidden="true">
        <path d="M4 8h46" fill="none" stroke="var(--ink-2)" strokeWidth="3" strokeLinecap="round" />
        <path d="M52 8l8-5M52 8l8 5" fill="none" stroke="var(--torn)" strokeWidth="2" strokeLinecap="round" />
        <path d="M68 8l-8-5M68 8l-8 5" fill="none" stroke="var(--torn)" strokeWidth="2" strokeLinecap="round" />
        <path d="M70 8h46" fill="none" stroke="var(--ink-2)" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <h1 id="not-found-title" className={styles.title}>
        That page isn't here
      </h1>
      <p className={styles.hint}>
        The link may be old or the address mistyped — nothing lives at this one.
      </p>
      <div className={styles.actions}>
        <Link className={styles.primary} to="/">
          Back to home
        </Link>
        <Link className={styles.secondary} to="/clients">
          See your clients
        </Link>
      </div>
    </section>
  );
}
