import { useState } from "react";
import { Link } from "react-router-dom";
import type { Connection } from "@core/types";
import { apiPost } from "../../lib/api.ts";
import { useConnections, useWorkflows } from "../../lib/hooks.ts";
import { EmptyState } from "../../components/product/EmptyState.tsx";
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
// Recent checks read relative ("just now", "3 minutes ago"); past a week the
// absolute date says more than "9 days ago".
const ago = (n: number, unit: string) => `Checked ${n} ${unit}${n === 1 ? "" : "s"} ago`;
const lastChecked = (at: Date | string | undefined) => {
  if (!at) return "Not checked yet";
  const mins = Math.max(0, Math.floor((Date.now() - new Date(at).getTime()) / 60_000));
  if (mins < 1) return "Checked just now";
  if (mins < 60) return ago(mins, "minute");
  const hours = Math.floor(mins / 60);
  if (hours < 24) return ago(hours, "hour");
  const days = Math.floor(hours / 24);
  if (days < 7) return ago(days, "day");
  return `Last checked ${new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
};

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

  // A brand-new workspace — the API answered with no connections and no
  // automations — gets the guided steps as the whole page (#258). A workspace
  // already running workflows just needs its first key, so it keeps this page's
  // heading and gets the connection-specific empty state instead.
  if (state === "live" && list.length === 0) {
    if (workflows.length === 0) return <NewWorkspaceEmpty />;
    return (
      <section className={styles.page}>
        <h1 className={styles.title}>Connections</h1>
        <EmptyState
          title="No platforms connected yet"
          hint="The n8n, Make or Zapier accounts your automations run on will appear here. Connect one and Mend can check its key still works."
          action={{ label: "Connect a platform", to: "/onboarding/connect" }}
        />
      </section>
    );
  }

  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Connections</h1>
      <p className={styles.lede}>The platforms your client workflows run on. Test a key to confirm Mend can still reach it.</p>
      {/* The fixture renders while the API is being checked, so only call it
          "Example data" once the API has actually proved unreachable. */}
      {state === "fixture" ? <p className={styles.noteTag}>Example data — your connections will appear here once the API is reachable.</p> : null}
      {state === "loading" ? <p className={styles.note}>Checking your workspace…</p> : null}
      <ul className={styles.list}>
        {list.map((c) => {
          const autos = workflows.filter((w) => w.platform === c.platform);
          return (
          <li key={c._id} className={`${styles.card} ${styles[c.status]}`} aria-busy={testing === c._id || undefined}>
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
                {lastChecked(c.testedAt)}
                {" · "}
                {autos.length ? <Link to="/workflows" className={styles.autoLink}>{`${autos.length} automation${autos.length === 1 ? "" : "s"} uses it`}</Link> : "No automations use it yet"}
              </p>
              {/* The pill is the polite live region: it announces the in-flight
                  test as well as the result. */}
              <p className={`${styles.pill} ${testing === c._id ? styles.status_testing : styles[`status_${c.status}`]}`} role="status">
                {testing === c._id ? "Testing…" : statusText[c.status]}
              </p>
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
