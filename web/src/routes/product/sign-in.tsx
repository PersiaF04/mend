import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { apiPost } from "../../lib/api.ts";
import styles from "./sign-in.module.css";

/**
 * Sign-in page. The demo button is the single primary action; the GitHub
 * link is the real auth path, kept secondary so the page has one primary.
 */
export function SignIn() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false);
  // #640: sign in to the seeded demo workspace, then go where the visitor was headed.
  // With the API unreachable, fall back to the onboarding walk-through.
  const tryDemo = async () => {
    setBusy(true);
    const next = params.get("next");
    const ok = await apiPost("/api/auth/demo", {}).then(() => true, () => false);
    navigate(ok ? (next?.startsWith("/") && !next.startsWith("//") ? next : "/") : "/onboarding/workspace");
  };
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
          disabled={busy}
          onClick={() => void tryDemo()}
        >
          Try the demo workspace
        </button>
        <a className={`${styles.button} ${styles.secondary}`} href="/api/auth/github/start">
          Sign in with GitHub
        </a>
      </div>
    </section>
  );
}
