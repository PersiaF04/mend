import { Link, useSearchParams } from "react-router-dom";
import type { Client, Impact, Workflow } from "@core/types";
import { useClients, useImpacts, useWorkflows, useWatchSummary, type WatchRun } from "../../lib/hooks.ts";
import { useLive } from "../../lib/useEvents.ts";
import { relativeTime } from "../../lib/time.ts";
import { demoThreads, demoWatch } from "../../fixtures/demo.ts";
import { NewWorkspaceEmpty } from "../../components/product/NewWorkspaceEmpty.tsx";
import { RunThread } from "../../components/RunThread.tsx";
import { useStagger } from "../../components/motion/index.ts";
import { WatchAside } from "../../components/product/WatchAside.tsx";
import { ClientDetail } from "./client-detail.tsx";
import styles from "./clients.module.css";

// Fixtures, shown only when the API is unreachable (#640); live reads come from the hooks.
const CLIENTS: Client[] = [
  { _id: "cl-acme", workspaceId: "ws-northlight", name: "Acme Gym", contactEmail: "sam@acmegym.co", reportEmail: "reports@northlight.agency", createdAt: new Date("2026-01-05") },
  { _id: "cl-bloom", workspaceId: "ws-northlight", name: "Bloom Dental", contactEmail: "pat@bloomdental.co", createdAt: new Date("2026-01-12") },
  { _id: "cl-kite", workspaceId: "ws-northlight", name: "Kite SaaS", contactEmail: "lee@kitesaas.io", reportEmail: "reports@northlight.agency", createdAt: new Date("2026-02-02") },
];
const WORKFLOWS: Workflow[] = [
  { _id: "wf-acme-invoice", client: "Acme Gym", name: "Send invoice", platform: "n8n", externalId: "3uYBw1cQ", version: 1, vendors: ["stripe"], fieldPaths: [], nodes: [] },
  { _id: "wf-acme-renewal", client: "Acme Gym", name: "Renewal reminder", platform: "make", externalId: "mk-1001", version: 1, vendors: ["stripe"], fieldPaths: [], nodes: [] },
  { _id: "wf-acme-churn", client: "Acme Gym", name: "Member churn alert", platform: "zapier", externalId: "zp-2001", version: 1, vendors: [], fieldPaths: [], nodes: [] },
  { _id: "wf-bloom-plan", client: "Bloom Dental", name: "Plan invoice to Xero", platform: "n8n", externalId: "n8-3001", version: 1, vendors: ["stripe"], fieldPaths: [], nodes: [] },
  { _id: "wf-bloom-sms", client: "Bloom Dental", name: "Appointment reminder SMS", platform: "make", externalId: "mk-3002", version: 1, vendors: [], fieldPaths: [], nodes: [] },
  { _id: "wf-bloom-review", client: "Bloom Dental", name: "Review request", platform: "n8n", externalId: "n8-3003", version: 1, vendors: [], fieldPaths: [], nodes: [] },
  { _id: "wf-kite-mrr", client: "Kite SaaS", name: "MRR to Google Sheets", platform: "make", externalId: "mk-4001", version: 1, vendors: ["stripe"], fieldPaths: [], nodes: [] },
  { _id: "wf-kite-dunning", client: "Kite SaaS", name: "Dunning email", platform: "n8n", externalId: "n8-4002", version: 1, vendors: ["stripe"], fieldPaths: [], nodes: [] },
  { _id: "wf-kite-trial", client: "Kite SaaS", name: "Trial signup to Slack", platform: "zapier", externalId: "zp-4003", version: 1, vendors: [], fieldPaths: [], nodes: [] },
];

/** Workflows a landed vendor change will break — fixture for now. */
const AT_RISK: ReadonlySet<string> = new Set(["wf-acme-invoice", "wf-bloom-plan", "wf-kite-mrr"]);

/** What each automation does for the client, in their words (#603). */
const SAYS: Record<string, string> = {
  "wf-acme-invoice": "Sends the invoice when a job is marked done",
  "wf-acme-renewal": "Texts members before their renewal lapses",
  "wf-acme-churn": "Flags members who have stopped coming in",
  "wf-bloom-plan": "Copies each treatment plan into Xero",
  "wf-bloom-sms": "Texts patients the day before they come in",
  "wf-bloom-review": "Asks for a review after a visit",
  "wf-kite-mrr": "Posts the month's MRR into the board sheet",
  "wf-kite-dunning": "Retries a failed card and emails the account",
  "wf-kite-trial": "Pings the team when a trial signs up",
};
const LAST_RAN: Record<string, string> = {
  "wf-acme-invoice": "8:00 am", "wf-acme-renewal": "6:12 pm", "wf-acme-churn": "7:41 am",
  "wf-bloom-plan": "8:00 am", "wf-bloom-sms": "6:58 pm", "wf-bloom-review": "5:20 pm",
  "wf-kite-mrr": "9:00 am", "wf-kite-dunning": "7:15 am", "wf-kite-trial": "4 minutes ago",
};

/** The message the team actually saw, inline where it broke (#603). */
const BROKEN: Record<string, { where: string; text: string; bad: string }> = {
  "wf-acme-invoice": { where: "Slack #billing", text: "Invoice total: ", bad: "undefined" },
  "wf-bloom-plan": { where: "Xero", text: "Plan total: ", bad: "null" },
  "wf-kite-mrr": { where: "the board sheet", text: "MRR: ", bad: "NaN" },
};

export const PLATFORM: Record<Workflow["platform"], string> = { n8n: "n8n", make: "Make", zapier: "Zapier" };

/** One automation: its platform's mark, what it does in the client's words, its run thread, health. */
export function Automation({ w, risky, runs }: { w: Workflow; risky: boolean; runs?: WatchRun[] }) {
  const newest = runs?.length ? [...runs].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0] : undefined;
  return (
    <li className={styles.auto}>
      <span className={styles["mark_" + w.platform]}>{PLATFORM[w.platform]}</span>
      <span className={styles.autoWhat}>{SAYS[w._id] ?? w.name}</span>
      <span className={styles.autoMeta}>
        {newest ? `Last ran ${relativeTime(newest.at)}` : `Last ran ${LAST_RAN[w._id] ?? "today"}`} ·{" "}
        <b className={risky ? styles.tornTxt : styles.heldTxt}><span aria-hidden="true">{risky ? "✗ " : "✓ "}</span>{risky ? "Needs fixing" : "Healthy"}</b>
      </span>
      <span className={styles.autoThread}><RunThread runs={runs ?? []} /></span>
    </li>
  );
}

/** One honest summary line for the client's header, counted from its real threads. */
function clientLine(wfs: Workflow[], threads: Record<string, WatchRun[]>): string {
  const rs = wfs.flatMap((w) => threads[w._id] ?? []);
  const wrong = rs.filter((r) => !r.ok).length;
  const autos = `${wfs.length} automation${wfs.length === 1 ? "" : "s"}`;
  return rs.length === 0 ? `${autos} · no runs this week` : `${autos} · ${rs.length} runs this week${wrong ? `, ${wrong} wrong` : ""}`;
}

/** The day a break is real: the live impact's detection, else the first torn run on its thread. */
export const dayOf = (at: string | Date | undefined) =>
  at ? new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : undefined;

/** One client; the one that needs you gets the message the team saw and the fix button. */
export function ClientList({ clients, workflows, atRisk = AT_RISK, threads = {}, impacts = [] }: { clients: Client[]; workflows: Workflow[]; atRisk?: ReadonlySet<string>; threads?: Record<string, WatchRun[]>; impacts?: Impact[] }) {
  // #988: client cards stagger in on first load, needs-you first; the CSS
  // animation runs on mount only, so reloads never replay it.
  const { row } = useStagger();
  const card = (base: string, i: number) => {
    const s = row(i);
    return { className: `${base} ${s.className}`, style: s.style };
  };
  if (clients.length === 0)
    return (
      <p className={styles.empty}>
        No clients yet — <Link to="/onboarding/client">add your first client</Link>
      </p>
    );
  const forClient = (c: Client) => workflows.filter((w) => w.client === c.name);
  const needing = clients.filter((c) => forClient(c).some((w) => atRisk.has(w._id)));
  const calm = clients.filter((c) => !needing.includes(c));
  const since = (w: Workflow) => dayOf(impacts.find((i) => i.workflowId === w._id)?.detectedAt ?? threads[w._id]?.find((r) => !r.ok)?.at);
  // #889: the broken automation leads the card's list whatever the fixture order was.
  const brokenFirst = (wfs: Workflow[]) => [...wfs].sort((a, b) => Number(atRisk.has(b._id)) - Number(atRisk.has(a._id)));
  return (
    // One real element — a fragment would flatten into `.split`'s grid items.
    <div>
      {needing.map((c, idx) => {
        const wfs = forClient(c);
        const broke = wfs.filter((w) => atRisk.has(w._id));
        const msgWf = broke.find((w) => BROKEN[w._id]);
        const msg = msgWf ? BROKEN[msgWf._id] : undefined;
        const date = broke[0] ? since(broke[0]) : undefined;
        return (
          <article key={c._id} {...card(styles.need, idx)}>
            <header className={styles.needHead}>
              <h2 className={styles.needName}>
                <Link className={styles.nameLink} to={`/clients?id=${c._id}`}>{c.name}</Link>
              </h2>
              {date && <p className={styles.needStatus}><span aria-hidden="true">✗ </span>Broken since {date}</p>}
            </header>
            <p className={styles.needWhat}>
              {clientLine(wfs, threads)}. {broke.length} automation{broke.length === 1 ? "" : "s"} broke{wfs.length > broke.length ? ` — the other ${wfs.length - broke.length} ran fine` : ""}.
              {msg && ` It has sent this in ${msg.where}${date ? ` since ${date}` : ""}:`}
            </p>
            {msg && (
              <div className={styles.msg} role="img" aria-label={`Message from ${msg.where}: ${msg.text}${msg.bad}`}>
                <span className={styles.av} aria-hidden="true">{c.name[0]}</span>
                <p className={styles.who}>{msg.where} <small>Today 8:00 am</small></p>
                <p className={styles.say}>{msg.text}<span className={styles.badTxt}>{msg.bad}</span></p>
              </div>
            )}
            <div className={styles.actions}>
              <Link className={idx === 0 ? styles.primary : styles.ghost} {...(idx === 0 ? { "data-primary": true } : {})} to="/approve">See the fix</Link>
              <p className={styles.note}>Already tested on 20 past invoices.</p>
            </div>
            <ul className={styles.autos}>
              {brokenFirst(wfs).map((w) => <Automation key={w._id} w={w} risky={atRisk.has(w._id)} runs={threads[w._id]} />)}
            </ul>
          </article>
        );
      })}
      <div className={styles.clientGrid}>
        {calm.map((c, i) => (
          <section key={c._id} {...card(styles.clientBlock, needing.length + i)} aria-label={c.name}>
            <h2 className={styles.calmName}>
              <Link className={styles.nameLink} to={`/clients?id=${c._id}`}>{c.name}</Link>
            </h2>
            <p className={styles.clientSum}><b className={styles.heldTxt}><span aria-hidden="true">✓ </span>Held</b> · {clientLine(forClient(c), threads)}</p>
            <ul className={styles.autos}>
              {forClient(c).map((w) => <Automation key={w._id} w={w} risky={atRisk.has(w._id)} runs={threads[w._id]} />)}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

export function Clients() {
  const [params] = useSearchParams();
  const { data: liveClients, state } = useClients(CLIENTS);
  const { data: liveWorkflows, state: wfState } = useWorkflows(WORKFLOWS);
  const { data: impacts, state: impactState, reload } = useImpacts([]);
  const { data: watch } = useWatchSummary(demoWatch);
  useLive(reload);
  const atRisk: ReadonlySet<string> = impactState === "live" ? new Set(impacts.map((i) => i.workflowId)) : AT_RISK;
  const example = state === "fixture" || wfState === "fixture";
  // Never mix sources: live clients with fixture workflows (or the reverse) showed bare
  // client names with no automations under them. If either read fell back, show the
  // whole example workspace, labelled.
  const clients = example ? CLIENTS : liveClients;
  const workflows = example ? WORKFLOWS : liveWorkflows;
  // Same rule for the watch summary: a live read with fixture workflows would key
  // threads by ids that don't exist on the page — show the whole example world.
  const shownWatch = example ? demoWatch : watch;
  const anyNeed = clients.some((c) => workflows.some((w) => w.client === c.name && atRisk.has(w._id)));
  const client = clients.find((c) => c._id === params.get("id"));
  if (client)
    return <ClientDetail client={client} workflows={workflows.filter((w) => w.client === client.name)} atRisk={atRisk} />;
  // A brand-new workspace — the API answered with no clients — gets the guided empty
  // state as the whole page, so its heading is the only h1 (#258).
  if (state === "live" && clients.length === 0) return <NewWorkspaceEmpty />;
  return (
    <section>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>Clients</h1>
          <p className={styles.lede}>
            Who Mend looks after, and what each of their automations is doing.{example ? <> <span className={styles.ex}>Example data</span></> : null}
          </p>
        </div>
        <Link className={anyNeed ? styles.ghost : styles.primary} {...(!anyNeed ? { "data-primary": true } : {})} to="/onboarding/client">Add a client</Link>
      </header>
      <div className={styles.split}>
        <ClientList clients={clients} workflows={workflows} atRisk={atRisk} threads={example ? demoThreads : watch?.threads ?? {}} impacts={impactState === "live" ? impacts : []} />
        <WatchAside watch={shownWatch} />
      </div>
    </section>
  );
}
