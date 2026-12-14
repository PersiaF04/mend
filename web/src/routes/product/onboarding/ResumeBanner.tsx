import { Link } from "react-router-dom";
import { clampStep, loadProgress, resumePath, TOTAL_STEPS } from "./progress.ts";
import styles from "./ResumeBanner.module.css";

/**
 * "Pick up where you left off" banner for onboarding pages — renders only
 * when a previous run saved progress (see progress.ts).
 */
export function ResumeBanner() {
  const progress = loadProgress();
  if (!progress) return null;
  return (
    <div className={styles.banner}>
      <p className={styles.text}>
        Pick up where you left off — step {clampStep(progress.step)} of {TOTAL_STEPS}
      </p>
      <Link className={styles.link} to={resumePath(progress)}>
        Continue
      </Link>
    </div>
  );
}
