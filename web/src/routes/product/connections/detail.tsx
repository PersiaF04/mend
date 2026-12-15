import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import type { ConnectionView } from "@core/types";
import listStyles from "../connections.module.css";
import styles from "./detail.module.css";

type ConnectionItem = Omit<ConnectionView, "createdAt" | "testedAt"> & { createdAt: string; testedAt?: string };

const PLATFORM: Record<ConnectionView["platform"], string> = { n8n: "n8n", make: "Make", zapier: "Zapier" };
const MARK: Record<ConnectionView["platform"], string> = { n8n: "n8n", make: "M", zapier: "Z" };
const STATUS: Record<ConnectionView["status"], string> = { connected: "Connected", error: "Not working", untested: "Not tested yet" };

const readError = async (res: Response, fallback: string) =>
  res.json().then((d: { error?: { message?: string } }) => d.error?.message || fallback, () => fallback);

const lastChecked = (at?: string) =>
  at
    ? `Last checked ${new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
    : "Not checked yet";

/** Product page — inspect a platform connection, re-test it, or rotate its API key. */
export function ConnectionDetail() {
  const { id = "" } = useParams();
  const [conn, setConn] = useState<ConnectionItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<{ msg: string; hint?: string; signIn?: boolean } | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState<"test" | "key" | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setConn(null);
    setLoadErr(null);
    fetch("/api/connections")
      .then(async (res) => {
        if (!alive) return;
        if (res.status === 401) return setLoadErr({ msg: "Sign in to view this connection.", signIn: true });
        if (!res.ok) return setLoadErr({ msg: await readError(res, "Couldn't load this connection."), hint: "Try again in a moment." });
        const found = ((await res.json()) as ConnectionItem[]).find((c) => c._id === id) ?? null;
        if (!found) return setLoadErr({ msg: "Connection not found.", hint: "It may have been removed, or the link is out of date." });
        setConn(found);
      })
      .catch(() => { if (alive) setLoadErr({ msg: "Couldn't reach Mend. Check your connection and try again." }); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [id]);

  const send = async (kind: "test" | "key", url: string, init: RequestInit, fallback: string, onOk: (next: ConnectionItem) => string) => {
    setBusy(kind);
    setFeedback(null);
    try {
      const res = await fetch(url, init);
      if (!res.ok) return setFeedback({ ok: false, text: await readError(res, fallback) });
      const next = (await res.json()) as ConnectionItem;
      setConn(next);
      setFeedback({ ok: true, text: onOk(next) });
    } catch { setFeedback({ ok: false, text: "Couldn't reach Mend. Try again." }); }
    finally { setBusy(null); }
  };

  const retest = () => conn && void send("test", `/api/connections/${encodeURIComponent(conn._id)}/test`, { method: "POST" }, "Couldn't test this connection.",
    (next) => (next.status === "connected" ? "Connection works." : next.statusDetail ?? "Test finished."));

  const rotateKey = (event: FormEvent) => {
    event.preventDefault();
    if (!conn || apiKey.trim().length < 8) return;
    void send("key", `/api/connections/${encodeURIComponent(conn._id)}`,
      { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ apiKey: apiKey.trim() }) },
      "Couldn't save the new key.", () => { setApiKey(""); return "Key saved. Test the connection to verify it."; });
  };

  return (
    <section className={styles.box}>
      <Link className={styles.back} to="/connections">← All connections</Link>
      {loading && (
        <div className={styles.loading} role="status" aria-label="Loading connection">
          <span className={`${styles.skel} ${styles.skTitle}`} />
          <span className={`${styles.skel} ${styles.skCard}`} />
          <span className={`${styles.skel} ${styles.skRow}`} />
        </div>
      )}
      {!loading && loadErr && (
        <div className={styles.alert} role="alert">
          <h1 className={styles.alertTitle}>{loadErr.msg}</h1>
          {loadErr.hint && <p className={styles.alertHint}>{loadErr.hint}</p>}
          {loadErr.signIn && <Link className={styles.alertLink} to="/sign-in">Sign in</Link>}
        </div>
      )}
      {!loading && conn && (
        <>
          <header className={styles.head}>
            <span className={`${listStyles.mark} ${listStyles[`mark_${conn.platform}`]}`} aria-hidden="true">
              {MARK[conn.platform]}
            </span>
            <h1 className={styles.title}>{PLATFORM[conn.platform]} connection</h1>
          </header>
          <section className={`${styles.card} ${styles[conn.status]}`} aria-label="Connection status">
            <div className={styles.statusRow}>
              <p className={`${styles.pill} ${styles[`pill_${conn.status}`]}`}>{STATUS[conn.status]}</p>
              <p className={styles.checked}>{lastChecked(conn.testedAt)}</p>
            </div>
            {conn.statusDetail && <p className={styles.detail}>{conn.statusDetail}</p>}
            <dl className={styles.facts}>
              <div className={styles.fact}>
                <dt className={styles.factName}>Platform URL</dt>
                <dd className={`${styles.factValue} ${styles.mono}`}>{conn.baseUrl}</dd>
              </div>
              <div className={styles.fact}>
                <dt className={styles.factName}>API key</dt>
                <dd className={`${styles.factValue} ${styles.mono}`}>Ending •••• <span>{conn.secretLast4}</span></dd>
              </div>
              <div className={styles.fact}>
                <dt className={styles.factName}>Added</dt>
                <dd className={styles.factValue}>
                  {new Date(conn.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                </dd>
              </div>
            </dl>
          </section>
          <button type="button" data-primary className={styles.primary} disabled={busy !== null} onClick={retest}>
            {busy === "test" ? "Testing…" : "Test connection"}
          </button>
          {feedback && (
            <p className={feedback.ok ? styles.notice : styles.alert} role={feedback.ok ? undefined : "alert"} aria-live={feedback.ok ? "polite" : undefined}>{feedback.text}</p>
          )}
          <form className={`${styles.card} ${styles.form}`} onSubmit={rotateKey} aria-labelledby="rotate-key-h">
            <h2 id="rotate-key-h" className={styles.sub}>Rotate API key</h2>
            <p className={styles.hint}>Paste a new key from {PLATFORM[conn.platform]} to replace the saved one.</p>
            <label className={styles.label} htmlFor="new-api-key">New API key</label>
            <input id="new-api-key" type="password" className={styles.field} value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" placeholder="Paste the new key" />
            <button type="submit" className={styles.secondary} disabled={busy !== null || apiKey.trim().length < 8}>{busy === "key" ? "Saving…" : "Save new key"}</button>
          </form>
        </>
      )}
    </section>
  );
}
