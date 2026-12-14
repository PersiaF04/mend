import { useState } from "react";
import { Link } from "react-router-dom";
import type { Connection } from "@core/types";
import styles from "./connections.module.css";

/** The fields this list renders — a subset of what GET /api/connections returns. */
type Row = Pick<Connection, "_id" | "platform" | "baseUrl" | "status" | "statusDetail" | "secretLast4">;

// TODO: wire GET /api/connections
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

/** Colour never carries status alone — every state also gets these words. */
const statusText: Record<Row["status"], string> = {
  connected: "Connected",
  error: "Error — test again",
  untested: "Not tested yet",
};

export function Connections() {
  const [rows, setRows] = useState(fixtureRows);
  const [testing, setTesting] = useState<string | null>(null);

  function testConnection(id: string) {
    setTesting(id);
    // Fixture behaviour: a test always succeeds after 800ms.
    window.setTimeout(() => {
      setRows((rs) => rs.map((r) => (r._id === id ? { ...r, status: "connected" as const } : r)));
      setTesting(null);
    }, 800);
  }

  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Connections</h1>
      <p className={styles.lede}>The platforms your client workflows run on. Test a key to confirm Mend can still reach it.</p>
      {rows.length === 0 ? (
        <div className={styles.empty}>
          <p>No connections yet</p>
          <Link className={styles.primary} to="/onboarding/connect">
            Connect a platform
          </Link>
        </div>
      ) : (
        <ul className={styles.list}>
          {rows.map((c) => (
            <li key={c._id} className={`${styles.card} ${styles[c.status]}`}>
              <div className={styles.meta}>
                <h2 className={styles.platform}>{platformName[c.platform]}</h2>
                <p className={styles.url}>{c.baseUrl}</p>
                <p className={styles.key}>Key ending •••• {c.secretLast4}</p>
                <p className={`${styles.status} ${styles[`status_${c.status}`]}`}>{statusText[c.status]}</p>
                {c.status === "error" && c.statusDetail ? <p className={styles.detail}>{c.statusDetail}</p> : null}
              </div>
              <button
                type="button"
                className={styles.secondary}
                disabled={testing === c._id}
                onClick={() => testConnection(c._id)}
              >
                {testing === c._id ? "Testing…" : "Test connection"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
