<<<<<<< HEAD
import { Link } from "react-router-dom";
import type { Client, Workflow } from "@core/types";
import styles from "./clients.module.css";

/** One client: who they are, their workflows, and which the vendor change breaks. */
export function ClientDetail({ client, workflows, atRisk }: { client: Client; workflows: Workflow[]; atRisk: ReadonlySet<string> }) {
  return (
    <section>
      <Link className={styles.back} to="/clients">
        ← All clients
      </Link>
      <h1 className={styles.title}>{client.name}</h1>
      <p className={styles.meta}>Contact: {client.contactEmail ?? "—"}</p>
      <p className={styles.meta}>Reports to: {client.reportEmail ?? "—"}</p>
      <h2 className={styles.sub}>Workflows</h2>
      <ul className={styles.list}>
        {workflows.map((w) => (
          <li key={w._id} className={atRisk.has(w._id) ? styles.rowRisk : styles.row}>
            <span className={styles.rowName}>{w.name}</span>
            <span className={styles.rowMeta}>{w.platform}</span>
            {atRisk.has(w._id) && <span className={styles.warning}>Will break on the Stripe change</span>}
          </li>
        ))}
      </ul>
      <Link className={styles.secondary} to="/map">
        View report preview
      </Link>
=======
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Client, ConnectionView, Workflow } from "@core/types";
import styles from "./client-detail.module.css";

export interface ReliabilityPoint { day: string; runs: number; failed: number; uptime: number; uptime7d: number; }
export interface ReliabilityIncident {
  vendor: string; change: string; workflow: string; platform: string; detectedAt: string;
  minutesToProvenFix: number; caughtBeforeCustomers: boolean; failedRuns: number; fixedBy: string; approvedBy: string;
}
export interface ClientReliability { uptime90d: number; series: ReliabilityPoint[]; incidents: ReliabilityIncident[]; }

type MeSummary = { user: { demo?: boolean }; role: "owner" | "engineer" | "viewer" | null };
type LoadState =
  | { kind: "loading" } | { kind: "unauth" } | { kind: "missing" }
  | { kind: "error"; message: string }
  | { kind: "ready"; client: Client; connections: ConnectionView[]; workflows: Workflow[]; reliability: ClientReliability | null; canTest: boolean };

const STATUS: Record<ConnectionView["status"], string> = { connected: "Connected", error: "Needs attention", untested: "Not tested" };

async function readError(res: Response, fallback: string): Promise<string> {
  try { return ((await res.json()) as { error?: { message?: string } }).error?.message || fallback; } catch { return fallback; }
}

function Sparkline({ series }: { series: ReliabilityPoint[] }) {
  if (series.length === 0) return null;
  const x = (i: number) => (series.length === 1 ? 150 : (i / (series.length - 1)) * 296 + 2);
  const y = (v: number) => 44 - Math.max(0, Math.min(1, v)) * 40;
  const points = series.map((p, i) => `${x(i).toFixed(1)},${y(p.uptime7d).toFixed(1)}`).join(" ");
  return (
    <svg className={styles.spark} viewBox="0 0 300 48" role="img" aria-label="90-day uptime trend">
      <polyline className={styles.sparkLine} points={points} />
      {series.map((p, i) => (p.failed > 0 ? <circle key={p.day} className={styles.sparkDip} cx={x(i)} cy={y(p.uptime7d)} r={3} /> : null))}
    </svg>
  );
}

/** Client detail page (#240): reliability, connections, workflows and recent incidents. */
export function ClientDetail() {
  const { id = "" } = useParams();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testNote, setTestNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState({ kind: "loading" });
    setTestNote(null);
    const enc = encodeURIComponent(id);
    // TODO(#149): GET /api/clients/:id/reliability (Lane D) and session-scoped GET /api/workflows?clientId= are not on main yet.
    Promise.all([
      fetch(`/api/clients/${enc}`),
      fetch(`/api/connections?clientId=${enc}`),
      fetch("/api/workflows"),
      fetch(`/api/clients/${enc}/reliability`),
      fetch("/api/me"),
    ])
      .then(async ([clientRes, connRes, wfRes, relRes, meRes]) => {
        if (cancelled) return;
        if (clientRes.status === 401) return setState({ kind: "unauth" });
        if (clientRes.status === 404) return setState({ kind: "missing" });
        if (!clientRes.ok) return setState({ kind: "error", message: await readError(clientRes, "Couldn't load this client.") });
        const client = (await clientRes.json()) as Client;
        const connections = connRes.ok ? ((await connRes.json()) as ConnectionView[]) : [];
        const workflows = wfRes.ok ? ((await wfRes.json()) as Workflow[]).filter((w) => w.client === client.name && (!w.workspaceId || w.workspaceId === client.workspaceId)) : [];
        const reliability = relRes.ok ? ((await relRes.json()) as ClientReliability) : null;
        const me = meRes.ok ? ((await meRes.json()) as MeSummary) : null;
        const canTest = Boolean(me && !me.user.demo && (me.role === "engineer" || me.role === "owner"));
        if (!cancelled) setState({ kind: "ready", client, connections, workflows, reliability, canTest });
      })
      .catch(() => { if (!cancelled) setState({ kind: "error", message: "Couldn't reach the server." }); });
    return () => { cancelled = true; };
  }, [id]);

  const testConnection = async (connId: string) => {
    setTestingId(connId);
    setTestNote(null);
    try {
      const res = await fetch(`/api/connections/${encodeURIComponent(connId)}/test`, { method: "POST" });
      if (!res.ok) return setTestNote(await readError(res, "Couldn't test that connection."));
      const updated = (await res.json()) as ConnectionView;
      setState((cur) => (cur.kind === "ready" ? { ...cur, connections: cur.connections.map((c) => (c._id === connId ? updated : c)) } : cur));
    } catch {
      setTestNote("Couldn't reach the server to test that connection.");
    } finally {
      setTestingId(null);
    }
  };

  if (state.kind === "loading") return <p className={styles.muted}>Loading client…</p>;
  if (state.kind === "unauth") {
    return (
      <section className={styles.page}>
        <h1 className={styles.title}>Sign in to view this client</h1>
        <Link className={styles.primary} to="/sign-in">Sign in</Link>
      </section>
    );
  }
  if (state.kind === "missing" || state.kind === "error") {
    return (
      <section className={styles.page}>
        <Link className={styles.back} to="/clients">All clients</Link>
        {state.kind === "missing" ? <h1 className={styles.title}>Client not found</h1> : <p className={styles.alert} role="alert">{state.message}</p>}
      </section>
    );
  }

  const { client, connections, workflows, reliability, canTest } = state;
  const emails = [client.contactEmail && `Contact: ${client.contactEmail}`, client.reportEmail && `Reports: ${client.reportEmail}`].filter(Boolean).join(" · ");
  return (
    <section className={styles.page}>
      <Link className={styles.back} to="/clients">All clients</Link>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>{client.name}</h1>
          {emails && <p className={styles.muted}>{emails}</p>}
        </div>
        <Link className={styles.primary} to={`/onboarding/connect?clientId=${encodeURIComponent(client._id)}`}>Connect platform</Link>
      </header>

      <section className={styles.card} aria-labelledby="h-reliability">
        <h2 id="h-reliability" className={styles.sectionTitle}>90-day reliability</h2>
        {reliability ? (
          <div className={styles.reliability}>
            <p className={styles.metric}>{(reliability.uptime90d * 100).toFixed(1)}%</p>
            <Sparkline series={reliability.series} />
          </div>
        ) : <p className={styles.muted}>Reliability history isn't live for this workspace yet.</p>}
      </section>

      <section className={styles.card} aria-labelledby="h-connections">
        <h2 id="h-connections" className={styles.sectionTitle}>Connections</h2>
        {testNote && <p className={styles.alert} role="alert">{testNote}</p>}
        {connections.length === 0 ? <p className={styles.muted}>No platforms connected yet.</p> : (
          <ul className={styles.list}>
            {connections.map((c) => (
              <li key={c._id} className={styles.row}>
                <div className={styles.rowMain}>
                  <span className={styles.rowTitle}>{c.platform}</span>
                  <span className={styles.mono}>{c.baseUrl} · ••••{c.secretLast4}</span>
                  <span className={c.status === "connected" ? styles.ok : c.status === "error" ? styles.bad : styles.muted}>
                    {STATUS[c.status]}{c.statusDetail ? ` — ${c.statusDetail}` : ""}
                  </span>
                </div>
                {canTest && (
                  <button type="button" className={styles.secondary} disabled={testingId === c._id} onClick={() => void testConnection(c._id)}>
                    {testingId === c._id ? "Testing…" : "Test"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.card} aria-labelledby="h-workflows">
        <h2 id="h-workflows" className={styles.sectionTitle}>Workflows</h2>
        {workflows.length === 0 ? <p className={styles.muted}>No workflows tracked for this client yet.</p> : (
          <ul className={styles.list}>
            {workflows.map((w) => (
              <li key={w._id} className={styles.row}>
                <div className={styles.rowMain}>
                  <span className={styles.rowTitle}>{w.name}</span>
                  <span className={styles.muted}>{w.platform}{w.vendors.length ? ` · ${w.vendors.join(", ")}` : ""}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.card} aria-labelledby="h-incidents">
        <h2 id="h-incidents" className={styles.sectionTitle}>Recent incidents</h2>
        {!reliability ? <p className={styles.muted}>Incident history will appear once reliability tracking is live.</p>
          : reliability.incidents.length === 0 ? <p className={styles.muted}>No incidents in the last 90 days.</p> : (
            <ul className={styles.list}>
              {reliability.incidents.map((inc, i) => (
                <li key={`${inc.workflow}-${inc.detectedAt}-${i}`} className={styles.row}>
                  <div className={styles.rowMain}>
                    <span className={styles.rowTitle}>{inc.workflow} — {inc.change}</span>
                    <span className={styles.muted}>{inc.vendor} · {inc.platform} · {inc.minutesToProvenFix} min to proven fix · fixed by {inc.fixedBy}</span>
                    <span className={inc.caughtBeforeCustomers ? styles.ok : styles.bad}>
                      {inc.caughtBeforeCustomers ? "Caught before customers" : `${inc.failedRuns} failed runs`}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
      </section>
>>>>>>> 80e9bea (feat(#240): client detail page)
    </section>
  );
}
