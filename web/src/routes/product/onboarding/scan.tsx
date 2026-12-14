import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import styles from "./scan.module.css";

/**
 * Demo fixture for the onboarding scan — the phases play out in plain words,
 * then the page lands on the alert the demo client would see first.
 */
const SCAN = {
  phases: [
    "Checking 42 workflows against the Stripe change",
    "7 workflows will break",
    "Pinpointing the first breakage",
  ],
  alert: {
    client: "Acme Corp",
    workflow: "Send invoice",
    platform: "n8n",
    error: "The next Stripe invoice won't include the field this workflow reads.",
    impact: "reads invoice.subscription, which Stripe removed",
  },
} as const;

/** Roughly a few seconds for the whole sequence. */
const PHASE_MS = 600;

const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function FirstScan() {
  const navigate = useNavigate();
  // Reduced motion: no timed auto-advance — every phase and the alert show at once.
  const [done, setDone] = useState(() => (prefersReducedMotion() ? SCAN.phases.length : 0));
  const finished = done >= SCAN.phases.length;

  useEffect(() => {
    if (done >= SCAN.phases.length) return;
    const timer = setTimeout(() => setDone(done + 1), PHASE_MS);
    return () => clearTimeout(timer);
  }, [done]);

  return (
    <section className={styles.page} aria-labelledby="scan-title">
      <p className={styles.step}>Step 4 of 4</p>
      <h1 id="scan-title" className={styles.title}>
        First scan
      </h1>
      <ol className={styles.phases} aria-live="polite" aria-busy={!finished}>
        {SCAN.phases.map((text, i) => {
          const complete = i < done;
          return (
            <li key={text} className={complete ? styles.phaseDone : styles.phase}>
              <span className={styles.dot} aria-hidden="true" />
              <span className={styles.phaseText}>{text}</span>
              <span className={styles.sr}>{complete ? "done" : "pending"}</span>
            </li>
          );
        })}
      </ol>
      {finished && (
        <div className={styles.alert}>
          <p className={styles.alertKicker}>First alert</p>
          <h2 className={styles.alertTitle}>
            {SCAN.alert.client} — {SCAN.alert.workflow} ({SCAN.alert.platform})
          </h2>
          <p className={styles.error}>{SCAN.alert.error}</p>
          <p className={styles.impact}>{SCAN.alert.impact}</p>
          <button type="button" className={styles.cta} onClick={() => navigate("/clients")}>
            See the fix
          </button>
        </div>
      )}
    </section>
  );
}
