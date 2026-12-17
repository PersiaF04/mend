import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Client, ConnectionView, Workflow } from "@core/types";
import { Automation, dayOf } from "./clients.tsx";
import type { Format } from "@number-flow/react";
import { RunThread } from "../../components/RunThread.tsx";
import { CountUp, Skeleton, useStagger } from "../../components/motion/index.ts";
import { Sparkline, type ReliabilityPoint } from "../../components/sparkline/Sparkline.tsx";
import { demoThreads, demoWatch } from "../../fixtures/demo.ts";
import { useImpacts, useWatchSummary } from "../../lib/hooks.ts";
import { useLive } from "../../lib/useEvents.ts";
import listStyles from "./clients.module.css";
import styles from "./client-detail.module.css";

export type { ReliabilityPoint } from "../../components/sparkline/Sparkline.tsx";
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
/** Status glyph beside the word — state is never colour alone (#935). */
const STATUS_GLYPH: Record<ConnectionView["status"], string> = { connected: "✓ ", error: "✗ ", untested: "– " };
const UPTIME: Format = { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 };

async function readError(res: Response, fallback: string): Promise<string> {
  try { return ((await res.json()) as { error?: { message?: string } }).error?.message || fallback; } catch { return fallback; }
}

/** Client detail page (#240): reliability, connections, workflows and recent incidents. */
export function ClientDetailPage() {
  const { id = "" } = useParams();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testNote, setTestNote] = useState<string | null>(null);
  // #874: each automation's run thread and the client's live at-risk state.
  const { data: watch, state: watchState, reload: reloadWatch } = useWatchSummary(demoWatch);
  const { data: impacts, state: impactState, reload } = useImpacts([]);
  useLive(() => (reload(), reloadWatch()));
  const { row } = useStagger();
  const rowProps = (i: number) => {
    const s = row(i);
    return { className: `${styles.row} ${s.className}`, style: s.style };
  };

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

  // #988: the page's own boxes pulse while it loads, so nothing jumps when it lands.
  if (state.kind === "loading") {
    return (
      <section className={styles.page} aria-busy="true">
        <Skeleton width={96} height="1.25rem" />
        <Skeleton width="min(20rem, 70%)" height="2.5rem" label="Loading client…" />
        {[0, 1, 2].map((i) => <Skeleton key={i} width="100%" height={140} radius="var(--r3)" />)}
      </section>
    );
  }
  if (state.kind === "unauth") {
    return (
      <section className={styles.page}>
        <h1 className={styles.title}>Sign in to view this client</h1>
        <Link className={styles.primary} to={`/sign-in?next=${encodeURIComponent(`/clients/${id}`)}`}>Sign in</Link>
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
  // Never mix sources: fixture threads only while the watch summary fell back.
  const example = watchState === "fixture" || watch.seeded === true;
  const threads = watchState === "fixture" ? demoThreads : watch.threads ?? {};
  // Live impacts only — a fixture risk set must never banner a real client's page.
  const atRisk: ReadonlySet<string> = impactState === "live" ? new Set<string>(impacts.map((i) => i.workflowId)) : new Set<string>();
  const needsFixing = workflows.filter((w) => atRisk.has(w._id));
  const brokenSince = needsFixing.length ? dayOf(impacts.find((i) => i.workflowId === needsFixing[0]._id)?.detectedAt) : undefined;
  return (
    <section className={styles.page}>
      <Link className={styles.back} to="/clients">All clients</Link>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>{client.name}</h1>
          {emails && <p className={styles.muted}>{emails}</p>}
        </div>
        <Link className={needsFixing.length ? styles.ghost : styles.primary} {...(needsFixing.length ? {} : { "data-primary": true })} to={`/onboarding/connect?clientId=${encodeURIComponent(client._id)}`}>Connect platform</Link>
      </header>

      {needsFixing.length > 0 && (
        <article className={listStyles.need}>
          {brokenSince && <p className={listStyles.needStatus}><span aria-hidden="true">✗ </span>Broken since {brokenSince}</p>}
          <p className={listStyles.needWhat}>
            {needsFixing.length === 1
              ? `${needsFixing[0].name} needs fixing — Mend has the fix ready.`
              : `${needsFixing.length} automations need fixing — Mend has the fixes ready.`}
          </p>
          <div className={listStyles.actions}>
            <Link className={listStyles.primary} data-primary to="/approve">See the fix</Link>
            <p className={listStyles.note}>Already tested on recorded runs.</p>
          </div>
        </article>
      )}

      <section className={styles.card} aria-labelledby="h-reliability">
        <h2 id="h-reliability" className={styles.sectionTitle}>90-day reliability</h2>
        {reliability ? (
          <div className={styles.reliability}>
            <p className={styles.metric}><CountUp value={reliability.uptime90d} format={UPTIME} locales="en-GB" /></p>
            <Sparkline series={reliability.series} breakDay={reliability.incidents[0]?.detectedAt?.slice(0, 10)} label="90-day uptime trend" />
          </div>
        ) : <p className={styles.muted}>Reliability history isn't live for this workspace yet.</p>}
      </section>

      <section className={styles.card} aria-labelledby="h-connections">
        <h2 id="h-connections" className={styles.sectionTitle}>Connections</h2>
        {testNote && <p className={styles.alert} role="alert">{testNote}</p>}
        {connections.length === 0 ? <p className={styles.muted}>No platforms connected yet.</p> : (
          <ul className={styles.list}>
            {connections.map((c, i) => (
              <li key={c._id} {...rowProps(i)}>
                <div className={styles.rowMain}>
                  <span className={styles.rowTitle}><span className={listStyles["mark_" + c.platform]}>{c.platform}</span></span>
                  <span className={styles.mono}>{c.baseUrl} · ••••{c.secretLast4}</span>
                  <span className={c.status === "connected" ? styles.ok : c.status === "error" ? styles.bad : styles.muted}>
                    <span aria-hidden="true">{STATUS_GLYPH[c.status]}</span>{STATUS[c.status]}{c.statusDetail ? ` — ${c.statusDetail}` : ""}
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
            {workflows.map((w, i) => (
              <li key={w._id} {...rowProps(i)}>
                <div className={styles.rowMain}>
                  <span className={styles.rowTitle}>{w.name}</span>
                  <span className={styles.muted}><span className={listStyles["mark_" + w.platform]}>{w.platform}</span>{w.vendors.length ? ` · ${w.vendors.join(", ")}` : ""}</span>
                  {atRisk.has(w._id) && <span className={styles.bad}><span aria-hidden="true">✗ </span>Needs fixing</span>}
                </div>
                <div className={styles.runs}>
                  <RunThread runs={threads[w._id] ?? []} example={example} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.card} aria-labelledby="h-fixes">
        <h2 id="h-fixes" className={styles.sectionTitle}>Recent fixes</h2>
        {!reliability ? <p className={styles.muted}>Fixes Mend has made will appear here once reliability tracking is live.</p>
          : reliability.incidents.length === 0 ? <p className={styles.muted}>Nothing needed fixing in the last 90 days.</p> : (
            <ul className={styles.list}>
              {reliability.incidents.map((inc, i) => (
                <li key={`${inc.workflow}-${inc.detectedAt}-${i}`} className={styles.row}>
                  <div className={styles.rowMain}>
                    <span className={styles.rowTitle}>{inc.workflow} — {inc.change}</span>
                    <span className={styles.muted}>{inc.vendor} · {inc.platform} · {inc.minutesToProvenFix} min to proven fix · fixed by {inc.fixedBy}</span>
                    <span className={inc.caughtBeforeCustomers ? styles.ok : styles.bad}>
                      <span aria-hidden="true">{inc.caughtBeforeCustomers ? "✓ " : "✗ "}</span>{inc.caughtBeforeCustomers ? "Caught before customers" : `${inc.failedRuns} failed runs`}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
      </section>
    </section>
  );
}

/** Fixture 90-day series for the demo detail (#603) — example data, labelled on screen. */
const DETAIL_SERIES: ReliabilityPoint[] = [
  "11-21", "11-24", "11-27", "11-30", "12-03", "12-06", "12-09", "12-12",
].map((d, i) => ({ day: `2026-${d}`, runs: 20, failed: i === 5 ? 1 : 0, uptime: i === 5 ? 0.95 : 1, uptime7d: i < 5 ? 1 : i === 5 ? 0.986 : 0.993 }));

/** Fixes Mend already made for this client, in plain words (#603). */
const RECENT_FIXES: Record<string, { change: string; did: string; when: string }[]> = {
  "cl-acme": [
    { change: "Stripe renamed invoice.subscription", did: "Mend rewrote the mapping and proved it on 20 recorded invoices", when: "Last week" },
    { change: "Make rotated a webhook secret", did: "Mend re-connected it and checked the last 12 reminders", when: "3 December" },
  ],
};

/** The message the team actually saw, inline where it broke (#603). */
const DETAIL_BROKEN: Record<string, { where: string; text: string; bad: string }> = {
  "wf-acme-invoice": { where: "Slack #billing", text: "Invoice total: ", bad: "undefined" },
};

/** One client inline in the list (#267, #603): needs-you card, reliability, automations, recent fixes. */
export function ClientDetail({ client, workflows, atRisk }: { client: Client; workflows: Workflow[]; atRisk: ReadonlySet<string> }) {
  const broke = workflows.find((w) => DETAIL_BROKEN[w._id] && atRisk.has(w._id));
  // DETAIL_BROKEN only keys fixture workflows, so the fixture thread's first torn run is the real date.
  const since = broke ? dayOf(demoThreads[broke._id]?.find((r) => !r.ok)?.at) : undefined;
  const fixes = RECENT_FIXES[client._id] ?? [];
  return (
    <section className={styles.page}>
      <Link className={styles.back} to="/clients">
        ← All clients
      </Link>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>{client.name}</h1>
          <p className={styles.muted}>
            {[client.contactEmail && `Contact: ${client.contactEmail}`, client.reportEmail && `Reports: ${client.reportEmail}`].filter(Boolean).join(" · ")}
          </p>
        </div>
      </header>
      {broke && (
        <article className={listStyles.need}>
          {since && <p className={listStyles.needStatus}><span aria-hidden="true">✗ </span>Broken since {since}</p>}
          <p className={listStyles.needWhat}>One automation broke — it has sent this in {DETAIL_BROKEN[broke._id].where}{since ? ` since ${since}` : ""}:</p>
          <div className={listStyles.msg} role="img" aria-label={`Message: ${DETAIL_BROKEN[broke._id].text}${DETAIL_BROKEN[broke._id].bad}`}>
            <span className={listStyles.av} aria-hidden="true">{client.name[0]}</span>
            <p className={listStyles.who}>{broke.name} <small>Today 8:00 am</small></p>
            <p className={listStyles.say}>{DETAIL_BROKEN[broke._id].text}<span className={listStyles.badTxt}>{DETAIL_BROKEN[broke._id].bad}</span></p>
          </div>
          <div className={listStyles.actions}>
            <Link className={listStyles.primary} data-primary to="/approve">See the fix</Link>
            <p className={listStyles.note}>Already tested on 20 past invoices.</p>
          </div>
        </article>
      )}
      <section className={styles.card} aria-labelledby="h-rel">
        <h2 id="h-rel" className={styles.sectionTitle}>90-day reliability <span className={listStyles.ex}>Example data</span></h2>
        <div className={styles.reliability}>
          <p className={styles.metric}>99.3%</p>
          <Sparkline series={DETAIL_SERIES} />
        </div>
      </section>
      <section className={styles.card} aria-labelledby="h-autos">
        <h2 id="h-autos" className={styles.sectionTitle}>What its automations do</h2>
        <ul className={listStyles.autos}>
          {workflows.map((w) => <Automation key={w._id} w={w} risky={atRisk.has(w._id)} />)}
        </ul>
      </section>
      <section className={styles.card} aria-labelledby="h-fx">
        <h2 id="h-fx" className={styles.sectionTitle}>Recent fixes</h2>
        {fixes.length === 0 ? (
          <p className={styles.muted}>Nothing needed fixing yet.</p>
        ) : (
          <ul className={listStyles.autos}>
            {fixes.map((f) => (
              <li key={f.change} className={listStyles.auto}>
                <span className={listStyles.autoWhat}>{f.change} — {f.did}</span>
                <span className={listStyles.autoMeta}>{f.when}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
