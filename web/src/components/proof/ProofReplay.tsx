import { useEffect, useRef, useState } from "react";
import type { Proof } from "@core/types";
import styles from "./ProofReplay.module.css";

/**
 * #635 — the proof as the moment: the automation's real past alerts replayed
 * one per beat, each flipping the broken output to the fixed one while the
 * counter climbs. `onDone` fires once the last tile flips — the fix page uses
 * it to light Approve; the landing lets it rest.
 */
export function ProofReplay({
  proof,
  before = "undefined",
  after,
  beatMs = 90,
  onDone,
}: {
  proof: Pick<Proof, "runs">;
  /** What the broken run printed. */
  before?: string;
  /** What the fixed run prints — the field Mend patched. */
  after: string;
  beatMs?: number;
  onDone?: () => void;
}) {
  const total = proof.runs.length;
  const [dealt, setDealt] = useState(0);
  const done = useRef(false);
  useEffect(() => {
    if (dealt >= total) {
      if (!done.current) {
        done.current = true;
        onDone?.();
      }
      return;
    }
    const t = setTimeout(() => setDealt((d) => d + 1), beatMs);
    return () => clearTimeout(t);
  }, [dealt, total, beatMs, onDone]);
  useEffect(() => {
    done.current = false;
    setDealt(0);
  }, [proof]);
  return (
    <div className={styles.wrap}>
      <ol className={styles.tiles} aria-label="Past alerts replayed against the fix">
        {proof.runs.slice(0, dealt).map((r) => (
          <li key={r.runId} className={`${styles.tile} ${r.passed ? "" : styles.tileFail}`} aria-label={r.passed ? "alert passed" : "alert failed"}>
            <span className={styles.flip} aria-hidden="true">
              <span className={styles.old}>{before}</span>
              <span className={styles.now}>{r.passed ? after : before}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className={styles.count} aria-live="polite">
        <b>{Math.min(dealt, total)}</b>/{total} came out right
      </p>
    </div>
  );
}
