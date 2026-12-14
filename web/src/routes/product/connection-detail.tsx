/** Connection detail (#241): one platform account's status, re-test and key rotation. */
import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import type { ConnectionView } from "@core/types";
import { clientName, findConnection, rotateKey, testConnection } from "./connection-api.ts";
import styles from "./connection-detail.module.css";

const STATUS: Record<ConnectionView["status"], string> = {
  connected: "connected",
  error: "something's wrong",
  untested: "not tested yet",
};

export function ConnectionDetail() {
  const { id = "" } = useParams();
  const [conn, setConn] = useState<ConnectionView | null>(null);
  const [client, setClient] = useState("");
  const [state, setState] = useState<"loading" | "missing" | "failed">("loading");
  const [busy, setBusy] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [newKey, setNewKey] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const c = await findConnection(id);
        if (!live) return;
        if (!c) return setState("missing");
        setConn(c);
        setClient(await clientName(c.clientId).catch(() => ""));
      } catch {
        if (live) setState("failed");
      }
    })();
    return () => {
      live = false;
    };
  }, [id]);

  const onTest = async () => {
    setBusy(true);
    setNote("");
    try {
      setConn(await testConnection(id));
    } catch (e) {
      setNote(e instanceof Error ? e.message : "the test failed");
    } finally {
      setBusy(false);
    }
  };

  const onRotate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNote("");
    try {
      const next = await rotateKey(id, newKey);
      setConn(next);
      setNewKey("");
      setRotating(false);
      setNote(`key saved — it now ends ${next.secretLast4}`);
    } catch (e2) {
      setNote(e2 instanceof Error ? e2.message : "couldn't save the key");
    } finally {
      setBusy(false);
    }
  };

  if (!conn) {
    return (
      <section className={styles.page}>
        <h1 className={styles.title}>Connection</h1>
        <p className={styles.lede}>
          {state === "loading" ? "loading…" : state === "missing" ? "no connection with that id" : "couldn't load it — refresh to try again"}
        </p>
        {state === "missing" && (
          <Link className={styles.back} to="/connections">
            all connections
          </Link>
        )}
      </section>
    );
  }

  return (
    <section className={styles.page}>
      <Link className={styles.back} to="/connections">
        ← all connections
      </Link>
      <h1 className={styles.title}>
        {client ? `${client}'s ` : ""}
        {conn.platform}
      </h1>
      <p className={styles.lede}>{conn.baseUrl}</p>
      <div className={styles.row}>
        <span className={`${styles.pill} ${styles[conn.status]}`}>{STATUS[conn.status]}</span>
        {conn.testedAt && (
          <time className={styles.mute} dateTime={new Date(conn.testedAt).toISOString()}>
            last checked {new Date(conn.testedAt).toLocaleString()}
          </time>
        )}
      </div>
      {conn.statusDetail && <p className={styles.mute}>{conn.statusDetail}</p>}
      <p className={styles.key}>API key ····{conn.secretLast4}</p>
      {rotating ? (
        <form className={styles.rotate} onSubmit={onRotate}>
          <label className={styles.label} htmlFor="new-key">
            New API key — generate one in {conn.platform} and paste it here
          </label>
          <input
            id="new-key"
            className={styles.input}
            type="password"
            required
            minLength={8}
            autoComplete="off"
            value={newKey}
            onChange={(e) => setNewKey(e.target.value)}
          />
          <div className={styles.actions}>
            <button className={styles.primary} disabled={busy}>
              {busy ? "saving…" : "Save new key"}
            </button>
            <button type="button" className={styles.ghost} onClick={() => setRotating(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className={styles.actions}>
          <button className={styles.primary} disabled={busy} onClick={onTest}>
            {busy ? "testing…" : "Test connection"}
          </button>
          <button className={styles.ghost} onClick={() => setRotating(true)}>
            Rotate key
          </button>
        </div>
      )}
      {note && (
        <p className={styles.note} role="status">
          {note}
        </p>
      )}
    </section>
  );
}
