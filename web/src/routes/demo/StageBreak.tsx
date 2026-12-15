import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiBase, eventsUrl } from "../../lib/api.ts";
import styles from "./StageBreak.module.css";

type State = "ready" | "sending" | "done" | "error";
interface ProofDoc { runs?: unknown[]; failed?: number; passed?: number }

const END_AFTER_MS = 30 * 60 * 1000;
const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** /stage/break — the judge's phone page. One tap flips the demo vendor to v2; after
   the tap the button becomes a progress list that ticks only on real server events
   (#738): sent → on the big screen → next run → caught → proven → waiting → fixed.
   Verified, or 30 minutes in, the page settles into its ended state. */
export function StageBreak() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [name, setName] = useState("");
  const [state, setState] = useState<State>("ready");

  const [live, setLive] = useState(false);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [onScreen, setOnScreen] = useState(false);
  const [caught, setCaught] = useState(false);
  const [proof, setProof] = useState<ProofDoc | null>(null);
  const [approved, setApproved] = useState(false);
  const [verified, setVerified] = useState(false);
  const [nextRunAt, setNextRunAt] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Real events only: the demo's stream plus the stage status poll (same signals
  // as the #728 strip — nothing ticks on a timer the server didn't send).
  useEffect(() => {
    const src = new EventSource(eventsUrl(), { withCredentials: true } as EventSourceInit);
    src.addEventListener("ready", () => setLive(true));
    src.onopen = () => setLive(true);
    src.addEventListener("break", () => setOnScreen(true));
    src.addEventListener("flagged", () => setCaught(true));
    src.addEventListener("proved", (e) => setProof(JSON.parse((e as MessageEvent).data)?.doc as ProofDoc));
    src.addEventListener("approved", (e) => {
      const d = JSON.parse((e as MessageEvent).data)?.doc as { decision?: string } | undefined;
      if (d?.decision === "approved") setApproved(true);
    });
    src.addEventListener("atlas", (e) => {
      const f = JSON.parse((e as MessageEvent).data) as { coll?: string; op?: string };
      if (f.coll === "incidents" && f.op && f.op !== "insert") setVerified(true);
    });
    return () => src.close();
  }, []);

  useEffect(() => {
    let dead = false;
    const poll = () =>
      fetch(`${apiBase()}/api/stage/status`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((s) => !dead && setNextRunAt(s?.nextRunAt ?? null))
        .catch(() => !dead && setNextRunAt(null));
    void poll();
    const t = setInterval(poll, 15_000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { dead = true; clearInterval(t); clearInterval(tick); };
  }, []);

  const flip = async (version: "v1" | "v2") => {
    setState("sending");
    const by = name.trim().slice(0, 24);
    const r = await fetch(`${apiBase()}/api/vendor/admin`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json", "x-vendor-admin-token": token },
      body: JSON.stringify(by ? { version, by } : { version }),
    }).catch(() => null);
    if (r?.ok) {
      if (version === "v2") { setState("done"); setSentAt(Date.now()); }
      navigator.vibrate?.(40);
    } else {
      setState("error");
    }
  };

  const ended = state === "done" && sentAt !== null && (verified || now - sentAt >= END_AFTER_MS);
  const nextIn = !caught && nextRunAt ? Math.max(0, Math.ceil((new Date(nextRunAt).getTime() - now) / 1000)) : undefined;
  const steps: { text: string; done: boolean }[] = [
    { text: "Sent", done: true },
    { text: "On the big screen", done: onScreen },
    { text: nextIn !== undefined ? `Next run due in ${fmt(nextIn)}` : "Next run", done: caught },
    { text: "Mend caught it: “undefined”", done: caught },
    { text: proof?.runs ? `Fix proven on ${proof.runs.length} real runs · ${proof.failed ?? 0} sent` : "Fix proven", done: !!proof },
    { text: "Waiting for approval", done: approved },
    { text: "Fixed", done: approved },
  ];

  if (ended)
    return (
      <section className={styles.page}>
        <h1 className={`${styles.h1} ${styles.done}`}>This demo ran at {clock(sentAt)}.</h1>
        <Link className={styles.what} to="/">Here’s what happened →</Link>
      </section>
    );

  if (state === "done")
    return (
      <section className={styles.page}>
        <p className={styles.pill} data-live={live || undefined}>{live ? "● LIVE · on the big screen" : "◌ connecting…"}</p>
        <h1 className={styles.h1}>Field renamed.</h1>
        <p className={styles.lede}>Mend catches it, proves a fix on real runs, and asks for one tap. Watch it happen:</p>
        <ol className={styles.progress} aria-label="What the demo is doing" aria-live="polite">
          {steps.map((s) => (
            <li key={s.text} className={s.done ? styles.tick : styles.wait} data-done={s.done || undefined}>
              {s.done ? "✓" : "◌"} {s.text}
            </li>
          ))}
        </ol>
        <p className={styles.safety}>Demo vendor and demo Slack only. No real client is touched.</p>
        <Link className={styles.what} to="/">What is Mend? →</Link>
      </section>
    );

  return (
    <section className={styles.page}>
      <p className={styles.pill} data-live={live || undefined}>{live ? "● LIVE · on the big screen" : "◌ connecting…"}</p>
      <h1 className={styles.h1}>Break it live.</h1>
      <p className={styles.lede}>
        Rename one field in a fake vendor. Watch the big screen: nothing errors,
        but the message goes wrong. It’s on the big screen in front of you.
      </p>
      <label className={styles.who}>
        <span className={styles.whoText}>Who’s breaking it? <span className={styles.opt}>(optional)</span></span>
        <input
          className={styles.name}
          type="text"
          value={name}
          maxLength={24}
          autoComplete="given-name"
          placeholder="First name"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <button
        type="button"
        className={styles.big}
        disabled={state === "sending"}
        onClick={() => flip("v2")}
      >
        {state === "sending" ? "Sending…" : (
          <>
            Change how the billing app names the customer
            <span className={styles.fields}><code>customer_name</code> → <code>customer.display_name</code></span>
          </>
        )}
      </button>
      {state === "error" && (
        <p className={styles.err} role="alert">Not confirmed — use the backup phone.</p>
      )}
      <p className={styles.safety}>Demo vendor and demo Slack only. No real client is touched.</p>
      <Link className={styles.what} to="/">What is Mend? →</Link>
    </section>
  );
}
