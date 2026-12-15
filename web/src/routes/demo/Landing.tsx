import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiPost } from "../../lib/api.ts";
import { demoProof } from "../../fixtures/demo.ts";
import { ProofReplay } from "../../components/proof/ProofReplay.tsx";
import styles from "./Landing.module.css";

/** What a signed-out visitor sees at `/` — what Mend is, and the proof, moving.
 *  No useApi here: a 401 would bounce the visitor to /sign-in before the page renders. */
export function Landing() {
  const proof = demoProof;
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  // Same as the sign-in page's demo button (#640): sign in to the seeded demo workspace, then go home.
  const tryDemo = async () => {
    setBusy(true);
    const ok = await apiPost("/api/auth/demo", {}).then(() => true, () => false);
    navigate(ok ? "/" : "/onboarding/workspace");
  };

  return (
    <section className={styles.page}>
      <h1 className={styles.h1}>
        Your automations break.
        <br />
        Mend proves the fix before you approve it.
      </h1>
      <p className={styles.lede}>
        Mend watches the workflows your clients rely on. When a platform change breaks one, it replays last month's real
        alerts against the fix — then asks for one tap.
      </p>
      <div className={styles.hero}>
        <p className={styles.heroLabel}>Live proof — the renewal alerts Mend fixed</p>
        <ProofReplay runs={proof.runs} before="undefined" after="Acme Ltd · £1,200 · 14 Dec" />
      </div>
      <div className={styles.actions}>
        <Link className="btn primary" to="/sign-in">
          Sign in
        </Link>
        <button type="button" className="btn ghost" onClick={tryDemo} disabled={busy}>
          Try the demo
        </button>
      </div>
    </section>
  );
}
