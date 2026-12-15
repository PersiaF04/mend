import { useState } from "react";
import { Link } from "react-router-dom";
import type { Connection } from "@core/types";
import { apiPost } from "../../lib/api.ts";
import { useApi } from "../../lib/useApi.ts";
import styles from "./connections.module.css";

/** The fields this list renders — a subset of what GET /api/connections returns. */
type Row = Pick<Connection, "_id" | "platform" | "baseUrl" | "status" | "statusDetail" | "secretLast4">;

// Fixture for the demo workspace — flagged "Example data" whenever the API is unreachable.
const fixtureRows: Row[] = [
  { _id: "conn_n8n", platform: "n8n", baseUrl: "https://n8n.acme.example", status: "connected", secretLast4: "1a2b" },
  {
    _id: "conn_make",
    platform: "make",
    baseUrl: "https://eu1.make.com",
    status: "error",
    statusDetail: "The platform answered 401 Unauthorized.",
    secretLast4: "9f3d",
  },
  { _id: "conn_zapier", platform: "zapier", baseUrl: "https://zapier.com", status: "untested", secretLast4: "77ee" },
];

const platformName: Record<Row["platform"], string> = { n8n: "n8n", make: "Make", zapier: "Zapier" };
const platformMark: Record<Row["platform"], string> = { n8n: "n8n", make: "M", zapier: "Z" };

/** Colour never carries status alone — every state also gets these words. */
const statusText: Record<Row["status"], string> = {
  connected: "Connected",
  error: "Error — test again",
  untested: "Not tested yet",
};

export function Connections() {
  const { data, state } = useApi<Row[]>("/api/connections", fixtureRows);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const list = rows ?? data;

  async function testConnection(c: Row) {
    setTesting(c._id);
    // Live: POST /test returns the probed connection. Fixture: resolve locally after a beat.
    const next = state === "live" ? await apiPost<Row>(`/api/connections/${c._id}/test`, {}).catch(() => null) : null;
    if (next) {
      setRows(list.map((r) => (r._id === c._id ? { ...r, ...next } : r)));
      setTesting(null);
      return;
    }
    window.setTimeout(() => {
      setRows((rs) => (rs ?? list).map((r) => (r._id === c._id ? { ...r, status: "connected" as const } : r)));
      setTesting(null);
    }, 800);
  }

  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Connections</h1>
      <p className={styles.lede}>The platforms your client workflows run on. Test a key to confirm Mend can still reach it.</p>
      {state === "fixture" ? <p className={styles.note}>Example data — your connections will appear here once the API is reachable.</p> : null}
      {list.length === 0 ? (
        <div className={styles.empty}>
          <p>No connections yet</p>
          <Link className={styles.primary} to="/onboarding/connect">
            Connect a platform
          </Link>
        </div>
      ) : (
        <ul className={styles.list}>
          {list.map((c) => (
            <li key={c._id} className={`${styles.card} ${styles[c.status]}`}>
              <span className={`${styles.mark} ${styles[`mark_${c.platform}`]}`} aria-hidden="true">
                {platformMark[c.platform]}
              </span>
              <div className={styles.meta}>
                <h2 className={styles.platform}>{platformName[c.platform]}</h2>
                <p className={styles.url}>{c.baseUrl}</p>
                <p className={styles.key}>Key ending •••• {c.secretLast4}</p>
                <p className={`${styles.pill} ${styles[`status_${c.status}`]}`}>{statusText[c.status]}</p>
                {c.status === "error" && c.statusDetail ? <p className={styles.detail}>{c.statusDetail}</p> : null}
              </div>
              <button
                type="button"
                className={styles.secondary}
                disabled={testing === c._id}
                onClick={() => testConnection(c)}
              >
                {testing === c._id ? "Testing…" : c.status === "untested" ? "Test connection" : "Re-test"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
