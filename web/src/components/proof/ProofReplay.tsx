import { useEffect, useRef, useState } from "react";
import type { ProofRun } from "@core/types";
import styles from "./ProofReplay.module.css";

/** One tile per beat — fifty real runs replay in about six seconds. */
const BEAT_MS = 120;

const reducedMotion = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The proof, visible: each past alert as a small tile that appears showing the
 * broken output (`before`), then flips to the fixed text. `onDone` fires once
 * every run has replayed — the caller lights its primary action on it.
 */
export function ProofReplay({
  runs,
  before,
  after,
  onDone,
}: {
  runs: ProofRun[];
  /** The output the automation sent while broken — usually `undefined`. */
  before: string;
  /** What the fix makes the same alert say. */
  after: string;
  onDone?: () => void;
}) {
  // Reduced motion: straight to the finished state, no replay.
  const [shown, setShown] = useState(() => (reducedMotion() ? runs.length : 0));
  const done = shown >= runs.length;
  const fired = useRef(false);

  useEffect(() => {
    if (done) {
      if (!fired.current) {
        fired.current = true;
        onDone?.();
      }
      return;
    }
    const t = setTimeout(() => setShown((n) => n + 1), BEAT_MS);
    return () => clearTimeout(t);
  }, [shown, done, onDone]);

  const passed = runs.slice(0, shown).filter((r) => r.passed).length;

  return (
    <div className={styles.wrap}>
      <ol className={styles.tiles} aria-hidden="true">
        {runs.slice(0, shown).map((r) => (
          <li key={r.runId} className={r.passed ? styles.tile : `${styles.tile} ${styles.tileFail}`}>
            <span className={styles.flip}>
              <span className={styles.old}>{before}</span>
              <span className={styles.now}>{r.passed ? after : (r.error ?? "still broken")}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className={styles.count} aria-live="polite">
        {done ? (
          <>
            <b>{passed}/{runs.length}</b> real alerts come out right.
          </>
        ) : (
          <>Replaying last month&apos;s real alerts — {shown}/{runs.length}</>
        )}
      </p>
    </div>
  );
}
