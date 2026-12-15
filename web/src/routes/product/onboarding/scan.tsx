import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { clearProgress } from "./progress.ts";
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
  total: 42,
  names: [
    "send-invoice",
    "crm-sync",
    "payment-failed",
    "weekly-report",
    "slack-notify",
    "lead-capture",
    "refund-watch",
    "dunning-retry",
    "month-end-close",
    "receipt-mailer",
    "quota-watch",
    "audit-trail",
  ],
  alert: {
    client: "Acme Corp",
    workflow: "Send invoice",
    platform: "n8n",
    error: "The next Stripe invoice won't include the field this workflow reads.",
    impact: "reads invoice.subscription, which Stripe removed",
  },
} as const;

/** Twelve beats of 150ms — the whole scan lands in about two seconds. */
const TICK_MS = 150;
const STEPS = 12;
/** Steps at which each phase ticks over to done. */
const PHASE_DONE = [4, 8, STEPS];

const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function FirstScan() {
  const navigate = useNavigate();
  // Reduced motion: no timed auto-advance — every phase and the alert show at once.
  const [step, setStep] = useState(() => (prefersReducedMotion() ? STEPS : 0));
  const finished = step >= STEPS;
  const checked = Math.min(SCAN.total, Math.floor((step / STEPS) * SCAN.total));

  useEffect(() => {
    if (step >= STEPS) return;
    const timer = setTimeout(() => setStep(step + 1), TICK_MS);
    return () => clearTimeout(timer);
  }, [step]);

  return (
    <section className={styles.page} aria-labelledby="scan-title">
      <p className={styles.step}>Step 4 of 4</p>
      <h1 id="scan-title" className={styles.title}>
        First scan
      </h1>

      <div className={styles.progress} role="progressbar" aria-valuenow={checked} aria-valuemin={0} aria-valuemax={SCAN.total}>
        <div className={styles.progressFill} style={{ width: `${(checked / SCAN.total) * 100}%` }} />
      </div>
      <p className={styles.count}>
        {checked} of {SCAN.total} workflows checked
      </p>

      <ol className={styles.phases} aria-live="polite" aria-busy={!finished}>
        {SCAN.phases.map((text, i) => {
          const complete = step >= PHASE_DONE[i];
          const active = !complete && (i === 0 || step >= PHASE_DONE[i - 1]);
          return (
            <li key={text} className={complete ? styles.phaseDone : active ? styles.phaseActive : styles.phase}>
              <span className={complete ? styles.dot : active ? styles.dotLive : styles.dot} aria-hidden="true" />
              <span className={styles.phaseText}>{text}</span>
              <span className={styles.sr}>{complete ? "done" : active ? "in progress" : "pending"}</span>
            </li>
          );
        })}
      </ol>

      <ul className={styles.log} aria-hidden="true">
        {SCAN.names.slice(0, step).map((name) => (
          <li key={name} className={name === "payment-failed" ? styles.logHit : styles.logRow}>
            {name} {name === "payment-failed" ? "— will break" : "· ok"}
          </li>
        ))}
      </ul>

      {finished && (
        <div className={styles.alert}>
          <p className={styles.alertKicker}>First alert</p>
          <h2 className={styles.alertTitle}>
            {SCAN.alert.client} — {SCAN.alert.workflow} ({SCAN.alert.platform})
          </h2>
          <p className={styles.error}>{SCAN.alert.error}</p>
          <p className={styles.impact}>{SCAN.alert.impact}</p>
          <button
            type="button"
            className={styles.cta}
            onClick={() => {
              clearProgress(); // onboarding done — no "pick up where you left off"
              navigate("/clients");
            }}
          >
            See the fix
          </button>
        </div>
      )}
    </section>
  );
}
