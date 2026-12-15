import { useEffect, useRef } from "react";
import { relativeTime } from "../lib/time.ts";
import styles from "./RunThread.module.css";

/** One real run on the thread. `ok` is Mend's read of the message it posted. */
export interface ThreadRun { at: string; ok: boolean; outputText?: string | null }

/** The newest 24 runs fit the row on a phone; older ones fall off the left. */
const CAP = 24;
const day = (at: string) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const WORDS = { ok: "ran clean", torn: "sent garbage", stitch: "mended" } as const;
type Kind = keyof typeof WORDS;

/** The tick a run draws: --held when clean, a --torn gap when it said success
 * but sent garbage, a --thread stitch on the first clean run after a gap — the
 * run where Mend mended it. Derived from real runs only; nothing is invented. */
const kind = (r: ThreadRun, prev?: ThreadRun): Kind => (!r.ok ? "torn" : prev && !prev.ok ? "stitch" : "ok");

/** The run thread: each automation's recent real runs as a row of ticks, oldest
 * to newest, with a plain-text summary ("14 runs, 1 wrong, mended 18 Nov") so
 * colour never carries the meaning alone. */
export function RunThread({ runs, example }: { runs: ThreadRun[]; example?: boolean }) {
  const sorted = [...runs].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-CAP);
  // Only a run arriving after mount moves: the new tick slides in from the right.
  const lastSeen = useRef<string | null>(null);
  const last = sorted.at(-1)?.at ?? null;
  const entering = lastSeen.current !== null && last !== lastSeen.current;
  useEffect(() => {
    lastSeen.current = last;
  });
  if (sorted.length === 0)
    return (
      <p className={styles.none}>
        No runs yet{example ? <> <span className={styles.ex}>Example data</span></> : null}
      </p>
    );
  const wrong = sorted.filter((r) => !r.ok).length;
  const mended = sorted.map((r, i) => kind(r, sorted[i - 1])).lastIndexOf("stitch");
  const summary = `${sorted.length} run${sorted.length === 1 ? "" : "s"}${wrong ? `, ${wrong} wrong` : ""}${mended >= 0 ? `, mended ${day(sorted[mended].at)}` : ""}`;
  return (
    <figure className={styles.thread}>
      <ol className={styles.row} aria-label={summary}>
        {sorted.map((r, i) => {
          const k = kind(r, sorted[i - 1]);
          const when = relativeTime(r.at);
          return (
            <li key={`${r.at}-${i}`} className={styles.cell}>
              <span
                className={`${styles.tick} ${styles[k]}${i === sorted.length - 1 ? ` ${styles.head}` : ""}${entering && i === sorted.length - 1 ? ` ${styles.enter}` : ""}`}
                role="img"
                tabIndex={0}
                aria-label={`${WORDS[k]}, ${when}${r.outputText ? `: ${r.outputText}` : ""}`}
              >
                <span className={styles.tip} aria-hidden="true">
                  {WORDS[k]} · {when}
                  {r.outputText ? <><br />{r.outputText}</> : null}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      <figcaption className={styles.sum}>
        {summary}
        {example ? <> · <span className={styles.ex}>Example data</span></> : null}
      </figcaption>
    </figure>
  );
}
