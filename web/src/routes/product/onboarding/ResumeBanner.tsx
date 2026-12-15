import { useState } from "react";
import { Link } from "react-router-dom";
import type { OnboardingProgress } from "./progress.ts";
import {
  clampStep,
  clearProgress,
  loadProgress,
  resumePath,
  STEP_PATHS,
  TOTAL_STEPS,
} from "./progress.ts";
import styles from "./ResumeBanner.module.css";

/**
 * "Pick up where you left off" banner for onboarding pages — renders only
 * when a previous run saved progress (see progress.ts). Dismissing drops the
 * saved run so the offer doesn't come back on the next visit.
 */
export function ResumeBanner() {
  // Snapshot once at mount: the banner doesn't react to later saves.
  const [progress, setProgress] = useState<OnboardingProgress | null>(() => loadProgress());
  if (!progress) return null;
  const step = clampStep(progress.step);
  const dismiss = () => {
    clearProgress(); // "don't resume" — forget the run so it isn't offered again
    setProgress(null);
  };
  return (
    <div className={styles.banner}>
      <div className={styles.body}>
        <p className={styles.text}>
          Pick up where you left off — step {step} of {TOTAL_STEPS}
        </p>
        {/* Visual echo of "step N of 4"; the text above already says it, so
            the meter stays hidden from assistive tech. */}
        <ol className={styles.meter} aria-hidden="true">
          {STEP_PATHS.map((path, i) => (
            <li key={path} className={i < step ? styles.meterDone : styles.meterStep} />
          ))}
        </ol>
      </div>
      <div className={styles.actions}>
        <Link className={styles.link} to={resumePath(progress)}>
          Continue
        </Link>
        <button type="button" className={styles.dismiss} onClick={dismiss}>
          Dismiss
        </button>
      </div>
    </div>
  );
}
