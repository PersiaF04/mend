import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiPost } from "../../lib/api.ts";
import { demoProof } from "../../fixtures/demo.ts";
import { Strands } from "../../components/strands/Strands.tsx";
import { IncidentWindow } from "./IncidentWindow.tsx";
import styles from "./Landing.module.css";

/** One beat per replayed run — about five seconds for the fifty. */
const BEAT_MS = 100;
const TOTAL = demoProof.runs.length;

const reducedMotion = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What a signed-out visitor sees at `/` — the Signal hero (DESIGN.md): run-strands flow
 *  behind the claim while the proof counter ticks. No useApi here: a 401 would bounce
 *  the visitor to /sign-in. */
export function Landing() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [n, setN] = useState(() => (reducedMotion() ? TOTAL : 0));
  const done = n >= TOTAL;

  useEffect(() => {
    if (done) return;
    const t = setTimeout(() => setN((v) => v + 1), BEAT_MS);
    return () => clearTimeout(t);
  }, [n, done]);

  // Same as the sign-in page's demo button (#640): sign in to the seeded demo workspace, then go home.
  const tryDemo = async () => {
    setBusy(true);
    const ok = await apiPost("/api/auth/demo", {}).then(() => true, () => false);
    navigate(ok ? "/" : "/onboarding/workspace");
  };

  return (
    <section className={styles.page}>
      <Strands className={styles.strands} />
      <div className={styles.hero}>
        <p className={styles.live}>
          Runs re-checked in this demo: <b>{n} / {TOTAL}</b> · messages sent: <b>0</b>
        </p>
        <h1 className={styles.h1}>
          Your automations say&nbsp;✓. <span>Mend reads what they actually sent.</span>
        </h1>
        <p className={styles.lede}>
          For teams running n8n, Zapier and Make. Mend catches the runs that report success and send garbage,
          proves the fix on your past runs, and waits for your yes.
        </p>
        <div className={styles.ctas}>
          <Link className="btn primary" to="/stage/break">Break the demo vendor</Link>
          <button type="button" className="btn ghost" onClick={tryDemo} disabled={busy}>
            or try the demo
          </button>
        </div>
      </div>
      <div className={styles.stage}>
        <IncidentWindow />
      </div>
      <footer className={styles.footer}>
        <Link className="textlink" to="/sign-in">Sign in</Link>
      </footer>
    </section>
  );
}
