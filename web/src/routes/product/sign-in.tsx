import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError, apiPost } from "../../lib/api.ts";
import styles from "./sign-in.module.css";

/** Failed demo sign-in, in plain words: Mend didn't answer, or it refused. */
const FAILURES = {
  offline: {
    title: "Can't reach Mend",
    detail: "Check your connection and try again — or take the walk-through below.",
  },
  refused: {
    title: "The demo workspace wouldn't open",
    detail: "Try again, or sign in with GitHub below.",
  },
  github: {
    title: "GitHub sign-in didn't finish",
    detail: "It took too long or was interrupted. Sign in with GitHub again, or try the demo.",
  },
} as const;

/**
 * Sign-in page. The demo button is the single primary action; the GitHub
 * link is the real auth path, kept secondary so the page has one primary.
 */
export function SignIn() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false);
  // The GitHub callback sends a refused sign-in back here as ?error=github.
  const [fail, setFail] = useState<keyof typeof FAILURES | null>(params.get("error") === "github" ? "github" : null);
  // #640: sign in to the seeded demo workspace, then go where the visitor was headed.
  // When it fails, say so plainly and offer the onboarding walk-through (#830).
  const tryDemo = async () => {
    setBusy(true);
    setFail(null);
    const next = params.get("next");
    const ok = await apiPost("/api/auth/demo", {}).then(
      () => true,
      (err: unknown) => {
        setFail(err instanceof ApiError && err.status > 0 ? "refused" : "offline");
        return false;
      },
    );
    setBusy(false);
    if (ok) navigate(next?.startsWith("/") && !next.startsWith("//") ? next : "/");
  };
  const failure = fail ? FAILURES[fail] : null;
  return (
    <section className={styles.page} aria-labelledby="sign-in-title" aria-busy={busy}>
      <div className={styles.card}>
        <h1 id="sign-in-title" className={styles.visuallyHidden}>
          Sign in
        </h1>
        <p className={styles.brand}>Mend</p>
        <h2 className={styles.headline}>
          See which client workflows a vendor change will break — before it breaks
        </h2>
        {failure && (
          <div className={styles.alert} role="alert">
            <p className={styles.alertTitle}>{failure.title}</p>
            <p className={styles.alertDetail}>{failure.detail}</p>
            <Link className="textlink" to="/onboarding/workspace">
              Take the walk-through instead
            </Link>
          </div>
        )}
        <div className={styles.actions}>
          <button
            type="button"
            className="btn primary"
            data-primary
            disabled={busy}
            onClick={() => void tryDemo()}
          >
            {busy ? "Opening the demo workspace…" : "Try the demo workspace"}
          </button>
          <a className="btn ghost" href="/api/auth/github/start">
            Sign in with GitHub
          </a>
        </div>
        <p className={styles.pending} role="status">
          {busy ? "Seeding a fresh demo workspace — this can take a few seconds." : ""}
        </p>
      </div>
    </section>
  );
}
