import { useEffect, useState } from "react";
import NumberFlow from "@number-flow/react";
import { Link, useNavigate } from "react-router-dom";
import { apiPost } from "../../lib/api.ts";
import { useEvents } from "../../lib/useEvents.ts";
import { demoProof } from "../../fixtures/demo.ts";
import { Strands, type StrandMood } from "../../components/strands/Strands.tsx";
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

  // #943 live state: the strands follow the demo over the same SSE the stage reads.
  // History replays newest-first, so landing mid-demo resolves the right mood;
  // signed-out → stream refused → events stays empty → calm (spec: never fake).
  const { events } = useEvents();
  const fi = events.findIndex((e) => e.stage === "flagged");
  const ai = events.findIndex((e) => e.stage === "approved" && (e.doc as { decision?: string })?.decision === "approved");
  const pi = events.findIndex((e) => e.stage === "matched" || e.stage === "proved");
  const brokenRuns = fi === -1 ? 0 : events.filter((e) => e.stage === "flagged").length;
  const mood: StrandMood =
    fi === -1 && ai === -1 ? "calm"
    : ai !== -1 && (fi === -1 || ai < fi) ? "fixed"
    : pi !== -1 && (fi === -1 || pi < fi) ? "proving" : "broken";
  const progress = mood === "proving" ? n / TOTAL : mood === "fixed" ? 1 : 0;

  // Proving restarts the replay so the green fill tracks the counter.
  useEffect(() => {
    if (mood === "proving") setN(reducedMotion() ? TOTAL : 0);
  }, [mood]);

  useEffect(() => {
    if (done) return;
    const t = setTimeout(() => setN((v) => v + 1), BEAT_MS);
    return () => clearTimeout(t);
  }, [n, done]);

  const liveLine =
    mood === "broken" ? <>Broken runs caught: <b><NumberFlow value={brokenRuns} /></b> · Mend is reading the cause</>
    : mood === "proving" ? <>Re-checking past runs with the fix: <b><NumberFlow value={n} /> / {TOTAL}</b></>
    : mood === "fixed" ? <><b><NumberFlow value={TOTAL} /> / {TOTAL}</b> past runs pass · fix approved</>
    : <>Runs re-checked in this demo: <b><NumberFlow value={n} /> / {TOTAL}</b> · messages sent: <b>0</b></>;

  // Same as the sign-in page's demo button (#640): sign in to the seeded demo workspace, then go home.
  const tryDemo = async () => {
    setBusy(true);
    const ok = await apiPost("/api/auth/demo", {}).then(() => true, () => false);
    navigate(ok ? "/" : "/onboarding/workspace");
  };

  return (
    <section className={styles.page}>
      <Strands className={styles.strands} mood={mood} progress={progress} />
      <div className={styles.hero}>
        <p className={styles.live}>{liveLine}</p>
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
        <IncidentWindow fixed={mood === "fixed"} />
      </div>
      <div className={styles.logos} aria-label="Platforms Mend watches and vendors it reads">
        <small>Watches</small>
        <span>n8n</span><span>Zapier</span><span>Make</span>
        <small>Reads changes from</small>
        <span>Stripe</span>
        <Link className="textlink" to="/vendor/changelog">and your vendors</Link>
      </div>
      <section className={styles.sec}>
        <h2>From a silent break to an approved fix, before the client notices.</h2>
        <div>
          <p className={styles.num}>01</p>
          <h3>Read every run</h3>
          <p>Field by field, not just the status code.</p>
        </div>
        <div>
          <p className={styles.num}>02</p>
          <h3>Find the cause</h3>
          <p>A browser agent quotes the vendor's own changelog.</p>
        </div>
        <div>
          <p className={styles.num}>03</p>
          <h3>Prove, then ask</h3>
          <p>The fix replays on recorded runs. Nothing is sent until you approve.</p>
        </div>
      </section>
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <Link className={styles.footerLogo} to="/">mend</Link>
          <p className={styles.footerNote}>Watches n8n, Zapier and Make · reads vendor changes from Stripe, HubSpot and your vendors</p>
          <Link className={styles.footerLink} to="/sign-in">Sign in</Link>
        </div>
      </footer>
    </section>
  );
}
