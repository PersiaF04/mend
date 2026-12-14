import { useNavigate } from "react-router-dom";
import styles from "./sign-in.module.css";

/**
 * Sign-in page. The demo button is the single primary action; the GitHub
 * link is the real auth path, kept secondary so the page has one primary.
 */
export function SignIn() {
  const navigate = useNavigate();
  return (
    <section className={styles.page} aria-labelledby="sign-in-title">
      <h1 id="sign-in-title" className={styles.visuallyHidden}>
        Sign in
      </h1>
      <p className={styles.brand}>Mend</p>
      <h2 className={styles.headline}>
        See which client workflows a vendor change will break — before it breaks
      </h2>
      <div className={styles.actions}>
        <button
          type="button"
          className={`${styles.button} ${styles.primary}`}
          onClick={() => navigate("/onboarding/workspace")}
        >
          Try the demo workspace
        </button>
        <a className={`${styles.button} ${styles.secondary}`} href="/api/auth/github">
          Sign in with GitHub
        </a>
      </div>
    </section>
  );
}
