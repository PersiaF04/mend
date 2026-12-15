import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiPost } from "../../lib/api.ts";
import { demoProof } from "../../fixtures/demo.ts";
import styles from "./Landing.module.css";

/** One beat per replayed run — about five seconds for the fifty. */
const BEAT_MS = 100;
const TOTAL = demoProof.runs.length;

const reducedMotion = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Three of last month's real runs — each appears as the replay passes it.
const ROWS = [
  { date: "18 Nov", iso: "2026-11-18", at: 12 },
  { date: "25 Nov", iso: "2026-11-25", at: 30 },
  { date: "2 Dec", iso: "2026-12-02", at: 50 },
] as const;

const BROKEN = "Renewal due: undefined";
const FIXED = "Renewal due: Acme Gym · $1,200.00";

/** What a signed-out visitor sees at `/` — what Mend catches, the proof moving,
 *  one action. No useApi here: a 401 would bounce the visitor to /sign-in. */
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
      <h1 className={styles.h1}>
        Your automations say&nbsp;✓.
        <br />
        Some send garbage.
      </h1>
      <p className={styles.lede}>
        Mend reads the message, not the tick, and proves the fix on your real runs before you approve it.
      </p>
      <div className={styles.hero}>
        <p className={styles.heroLabel}>Live proof — the renewal alerts Mend fixed</p>
        <ol className={styles.rows}>
          {ROWS.map((r) => (
            <li key={r.date} className={`${styles.row} ${n >= r.at ? styles.in : ""}`}>
              <time className={styles.date} dateTime={r.iso}>{r.date}</time>
              <span className={styles.flip}>
                <span className={styles.before}>{BROKEN}</span>
                <span className={styles.arrow} aria-hidden="true">→</span>
                <span className={styles.now}>{FIXED}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className={styles.count} aria-live="polite">
          <b>{n} / {TOTAL}</b> real runs re-checked · 0 messages sent
        </p>
        <Link className="btn primary" to="/stage/break">Try it: break the demo vendor</Link>
      </div>
      <footer className={styles.footer}>
        <p className={styles.note}>Mend watches your n8n, Make and Zapier runs.</p>
        <p className={styles.details}>
          <Link className="textlink" to="/sign-in">Sign in</Link>
          {" · "}
          <button type="button" className="textlink" onClick={tryDemo} disabled={busy}>
            or try the demo
          </button>
        </p>
      </footer>
    </section>
  );
}
