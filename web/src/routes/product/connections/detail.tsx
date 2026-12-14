import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import type { ConnectionView } from "@core/types";
import styles from "./detail.module.css";

type ConnectionItem = Omit<ConnectionView, "createdAt" | "testedAt"> & { createdAt: string; testedAt?: string };

const PLATFORM: Record<ConnectionView["platform"], string> = { n8n: "n8n", make: "Make", zapier: "Zapier" };
const STATUS: Record<ConnectionView["status"], string> = { connected: "Connected", error: "Not working", untested: "Not tested yet" };

const readError = async (res: Response, fallback: string) =>
  res.json().then((d: { error?: { message?: string } }) => d.error?.message || fallback, () => fallback);

/** Product page — inspect a platform connection, re-test it, or rotate its API key. */
export function ConnectionDetail() {
  const { id = "" } = useParams();
  const [conn, setConn] = useState<ConnectionItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<{ msg: string; signIn?: boolean } | null>(null);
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
        if (!res.ok) return setLoadErr({ msg: await readError(res, "Couldn't load this connection.") });
        const found = ((await res.json()) as ConnectionItem[]).find((c) => c._id === id) ?? null;
        if (!found) return setLoadErr({ msg: "Connection not found." });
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
      <Link className={styles.back} to="/connections">All connections</Link>
      {loading && <p className={styles.meta}>Loading connection...</p>}
      {!loading && loadErr && (
        <div className={styles.alert} role="alert">
          <p>{loadErr.msg}</p>
          {loadErr.signIn && <Link className={styles.back} to="/sign-in">Sign in</Link>}
        </div>
      )}
      {!loading && conn && (
        <>
          <h1 className={styles.title}>{PLATFORM[conn.platform]} connection</h1>
          <p className={styles.url}>{conn.baseUrl}</p>
          <div className={`${styles.status} ${styles[conn.status]}`}>
            <p className={styles.statusLabel}>{STATUS[conn.status]}</p>
            {conn.statusDetail && <p className={styles.meta}>{conn.statusDetail}</p>}
            <p className={styles.meta}>
              API key ending in <span className={styles.mono}>{conn.secretLast4}</span>
              {conn.testedAt ? ` · Tested ${new Date(conn.testedAt).toLocaleString()}` : ""}
            </p>
          </div>
          <button type="button" data-primary className={styles.primary} disabled={busy !== null} onClick={retest}>
            {busy === "test" ? "Testing..." : "Test connection"}
          </button>
          {feedback && (
            <p className={feedback.ok ? styles.notice : styles.alert} role={feedback.ok ? undefined : "alert"} aria-live={feedback.ok ? "polite" : undefined}>{feedback.text}</p>
          )}
          <form className={styles.form} onSubmit={rotateKey}>
            <h2 className={styles.sub}>Rotate API key</h2>
            <label className={styles.label} htmlFor="new-api-key">New API key</label>
            <input id="new-api-key" type="password" className={styles.field} value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" placeholder="Paste the new key" />
            <button type="submit" className={styles.secondary} disabled={busy !== null || apiKey.trim().length < 8}>{busy === "key" ? "Saving..." : "Save new key"}</button>
          </form>
        </>
      )}
    </section>
  );
}
