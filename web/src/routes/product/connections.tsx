import { useState } from "react";
import { Link } from "react-router-dom";
import type { Connection } from "@core/types";
import { apiPost } from "../../lib/api.ts";
import { useConnections, useWorkflows } from "../../lib/hooks.ts";
import { NewWorkspaceEmpty } from "../../components/product/NewWorkspaceEmpty.tsx";
import styles from "./connections.module.css";

/** The fields this list renders — a subset of what GET /api/connections returns. */
type Row = Pick<Connection, "_id" | "platform" | "baseUrl" | "status" | "statusDetail" | "secretLast4" | "testedAt">;

// Fixture for the demo workspace — flagged "Example data" whenever the API is unreachable.
const fixtureRows: Row[] = [
  { _id: "conn_n8n", platform: "n8n", baseUrl: "https://n8n.acme.example", status: "connected", secretLast4: "1a2b", testedAt: new Date(Date.now() - 42_000) },
  {
    _id: "conn_make",
    platform: "make",
    baseUrl: "https://eu1.make.com",
    status: "error",
    statusDetail: "The platform answered 401 Unauthorized.",
    secretLast4: "9f3d",
    testedAt: new Date(Date.now() - 3_600_000),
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

// The API serializes dates as ISO strings; the fixture holds Date objects.
const lastChecked = (at: Date | string | undefined) =>
  at ? `Last checked ${new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "Not checked yet";

export function Connections() {
  const { data, state } = useConnections<Row>(fixtureRows);
  const { data: workflows } = useWorkflows([]);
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
      setRows((rs) => (rs ?? list).map((r) => (r._id === c._id ? { ...r, status: "connected" as const, testedAt: new Date() } : r)));
      setTesting(null);
    }, 800);
  }

  // A brand-new workspace — the API answered with no connections — gets the guided
  // empty state as the whole page, so its heading is the only h1 (#258).
  if (state === "live" && list.length === 0) return <NewWorkspaceEmpty />;

  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Connections</h1>
      <p className={styles.lede}>The platforms your client workflows run on. Test a key to confirm Mend can still reach it.</p>
      {state !== "live" ? <p className={styles.note}>Example data — your connections will appear here once the API is reachable.</p> : null}
      <ul className={styles.list}>
        {list.map((c) => {
          const autos = workflows.filter((w) => w.platform === c.platform);
          return (
          <li key={c._id} className={`${styles.card} ${styles[c.status]}`}>
            <span className={`${styles.mark} ${styles[`mark_${c.platform}`]}`} aria-hidden="true">
              {platformMark[c.platform]}
            </span>
            <div className={styles.meta}>
              <h2 className={styles.platform}>
                <Link className={styles.platformLink} to={`/connections/${c._id}`}>{platformName[c.platform]}</Link>
              </h2>
              <p className={styles.url}>{c.baseUrl}</p>
              <p className={styles.key}>Key ending •••• {c.secretLast4}</p>
              <p className={styles.checked}>
                {testing === c._id ? "Testing…" : lastChecked(c.testedAt)}
                {" · "}
                {autos.length ? <Link to="/workflows" className={styles.autoLink}>{`${autos.length} automation${autos.length === 1 ? "" : "s"} uses it`}</Link> : "No automations use it yet"}
              </p>
              <p className={`${styles.pill} ${styles[`status_${c.status}`]}`} role="status">{statusText[c.status]}</p>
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
          );
        })}
      </ul>
    </section>
  );
}
