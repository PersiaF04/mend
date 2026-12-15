import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { clearProgress } from "./progress.ts";
import styles from "./scan.module.css";

/**
 * Demo fixture for the onboarding scan — the phases play out in plain words,
 * then the page lands on the alert the demo client would see first. Each
 * connected platform carries its own totals so the status lines read per-source.
 */
const SCAN = {
  platforms: [{ name: "n8n", workflows: 42, breaking: 7 }],
  phases: [
    "Checking 42 workflows against the Stripe change",
    "7 workflows will break",
    "Pinpointing the first breakage",
  ],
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

const TOTAL = SCAN.platforms.reduce((n, p) => n + p.workflows, 0);
const BREAKING = SCAN.platforms.reduce((n, p) => n + p.breaking, 0);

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
  const pct = Math.round((step / STEPS) * 100);
  const checked = Math.min(TOTAL, Math.floor((step / STEPS) * TOTAL));
  /* The "will break" tally ticks up while the second phase runs, landing on
     the fixture's seven — same state machine, no invented findings. */
  const breaking = Math.min(
    BREAKING,
    Math.floor((Math.max(0, step - PHASE_DONE[0]) / (PHASE_DONE[1] - PHASE_DONE[0])) * BREAKING),
  );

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

      <div
        className={styles.progress}
        role="progressbar"
        aria-label="Scan progress"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={`${checked} of ${TOTAL} workflows checked`}
      >
        <div className={styles.progressFill} style={{ width: `${pct}%` }} />
      </div>
      {/* The ticker itself would announce every beat; the phases list below
          is the live region, so this meta row stays visual only. */}
      <div className={styles.progressMeta} aria-hidden="true">
        <span className={finished ? undefined : styles.scanning}>{finished ? "Scan complete" : "Scanning"}</span>
        <span>{pct}%</span>
      </div>
      <p className={styles.count}>
        {checked} of {TOTAL} workflows checked
      </p>
      {step >= PHASE_DONE[0] && <p className={styles.breaking}>{breaking} will break</p>}

      <ul className={styles.platforms} aria-label="Platforms being scanned">
        {SCAN.platforms.map((p) => (
          <li key={p.name} className={styles.platform}>
            <span className={finished ? styles.dot : styles.dotLive} aria-hidden="true" />
            <span className={styles.platformName}>{p.name}</span>
            <span className={styles.platformStatus}>
              {finished
                ? `${p.workflows} workflows · ${p.breaking} will break`
                : `checking ${Math.min(p.workflows, checked)} of ${p.workflows}`}
            </span>
          </li>
        ))}
      </ul>

      <ol className={styles.phases} aria-live="polite" aria-busy={!finished}>
        {SCAN.phases.map((text, i) => {
          const complete = step >= PHASE_DONE[i];
          const active = !complete && (i === 0 || step >= PHASE_DONE[i - 1]);
          return (
            <li key={text} className={complete ? styles.phaseDone : active ? styles.phaseActive : styles.phase}>
              <span className={complete ? styles.dot : active ? styles.dotLive : styles.dot} aria-hidden="true" />
              <span className={styles.phaseText}>{text}</span>
              <span className={styles.phaseState}>{complete ? "done" : active ? "in progress" : "pending"}</span>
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
