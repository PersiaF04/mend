import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiPost } from "../../lib/api.ts";
import { demoProof } from "../../fixtures/demo.ts";
import { ProofReplay } from "../../components/proof/ProofReplay.tsx";
import styles from "./landing.module.css";

/**
 * #635 — public landing for signed-out visitors. One screen: what Mend is,
 * the proof replay as the hero, Sign in / Try the demo. The replay runs on the
 * fixture proof — the same 50 alerts the live proof page replays from the API.
 */
export function Landing() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const tryDemo = async () => {
    setBusy(true);
    const ok = await apiPost("/api/auth/demo", {}).then(() => true, () => false);
    navigate(ok ? "/" : "/sign-in");
  };
  return (
    <div className={styles.page}>
      <p className={styles.word}>
        <svg className={styles.mark} viewBox="0 0 30 30" aria-hidden="true">
          <path d="M3 15h24" stroke="var(--ink-2)" strokeWidth="4" strokeLinecap="round" />
          <path d="M9 9l4 12M15 9l4 12" stroke="var(--thread)" strokeWidth="3" strokeLinecap="round" />
        </svg>
        Mend
      </p>
      <h1 className={styles.h1}>
        A vendor update broke your clients&rsquo; automations. <em>Mend already has the fix.</em>
      </h1>
      <p className={styles.lede}>
        Mend watches every automation you run for clients, catches the one a vendor change
        just broke, and replays its own past alerts against the fix — so the proof is on
        screen before anyone approves it.
      </p>
      <div className={styles.cta}>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void tryDemo()}>
          Try the demo
        </button>
        <a className="btn" href="/api/auth/github">
          Sign in with GitHub
        </a>
      </div>
      <section className={styles.hero} aria-label="Proof, replayed">
        <h2>The proof, replayed</h2>
        <p className={styles.heroSub}>The last 50 renewal alerts, run through the fix:</p>
        <ProofReplay proof={demoProof} before="Renewal due: undefined" after="Acme Ltd · £1,200" />
      </section>
    </div>
  );
}
