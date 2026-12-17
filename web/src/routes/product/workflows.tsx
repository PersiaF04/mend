import { Link, useSearchParams } from "react-router-dom";
import type { Platform, Workflow } from "@core/types";
import { useImpacts, useWatchSummary, useWorkflows, type WatchRun, type WatchSummary } from "../../lib/hooks.ts";
import { useLive } from "../../lib/useEvents.ts";
import { demoThreads, demoWatch } from "../../fixtures/demo.ts";
import { RunThread } from "../../components/RunThread.tsx";
import { useStagger } from "../../components/motion/index.ts";
import { WatchAside } from "../../components/product/WatchAside.tsx";
import { PLATFORM } from "./clients.tsx";
import styles from "./workflows.module.css";

const PLATFORMS: readonly Platform[] = ["n8n", "make", "zapier"];

// Fixture, shown only when the API is unreachable; WorkflowsPage reads GET /api/workflows (#640).
export const WORKFLOWS: Workflow[] = [
  { _id: "wf-acme-n8n-send-invoice", platform: "n8n", externalId: "3uYBw1cQ", client: "Acme Gym", name: "Send invoice", version: 1, vendors: ["stripe"], fieldPaths: [], nodes: [] },
  { _id: "wf-acme-make-renewal-reminder", platform: "make", externalId: "mk-1001", client: "Acme Gym", name: "Renewal reminder", version: 1, vendors: ["stripe"], fieldPaths: [], nodes: [] },
  { _id: "wf-acme-zapier-member-churn-alert", platform: "zapier", externalId: "zp-2001", client: "Acme Gym", name: "Member churn alert", version: 2, vendors: [], fieldPaths: [], nodes: [] },
  { _id: "wf-bloom-n8n-plan-invoice-to-xero", platform: "n8n", externalId: "n8-3001", client: "Bloom Dental", name: "Plan invoice to Xero", version: 1, vendors: ["xero"], fieldPaths: [], nodes: [] },
  { _id: "wf-bloom-make-appointment-reminder-sms", platform: "make", externalId: "mk-3002", client: "Bloom Dental", name: "Appointment reminder SMS", version: 3, vendors: [], fieldPaths: [], nodes: [] },
  { _id: "wf-kite-n8n-dunning-email", platform: "n8n", externalId: "n8-4001", client: "Kite SaaS", name: "Dunning email", version: 2, vendors: ["stripe"], fieldPaths: [], nodes: [] },
  { _id: "wf-kite-make-mrr-to-google-sheets", platform: "make", externalId: "mk-4002", client: "Kite SaaS", name: "MRR to Google Sheets", version: 1, vendors: ["google-sheets"], fieldPaths: [], nodes: [] },
  { _id: "wf-kite-zapier-churn-survey", platform: "zapier", externalId: "zp-4003", client: "Kite SaaS", name: "Churn survey", version: 1, vendors: [], fieldPaths: [], nodes: [] },
];

// Fixture; live, a workflow is at risk while an impact names it (WorkflowsPage).
const AT_RISK: ReadonlySet<string> = new Set(["wf-acme-n8n-send-invoice", "wf-bloom-n8n-plan-invoice-to-xero", "wf-kite-make-mrr-to-google-sheets"]);

/** What each automation does, in the client's words (#603). */
const SAYS: Record<string, string> = {
  "wf-acme-n8n-send-invoice": "Sends the invoice when a job is marked done",
  "wf-acme-make-renewal-reminder": "Texts members before their renewal lapses",
  "wf-acme-zapier-member-churn-alert": "Flags members who have stopped coming in",
  "wf-bloom-n8n-plan-invoice-to-xero": "Copies each treatment plan into Xero",
  "wf-bloom-make-appointment-reminder-sms": "Texts patients the day before they come in",
  "wf-kite-n8n-dunning-email": "Retries a failed card and emails the account",
  "wf-kite-make-mrr-to-google-sheets": "Posts the month's MRR into the board sheet",
  "wf-kite-zapier-churn-survey": "Asks leavers why they left",
};
const LAST_RAN: Record<string, string> = {
  "wf-acme-n8n-send-invoice": "8:00 am", "wf-acme-make-renewal-reminder": "6:12 pm",
  "wf-acme-zapier-member-churn-alert": "7:41 am", "wf-bloom-n8n-plan-invoice-to-xero": "8:00 am",
  "wf-bloom-make-appointment-reminder-sms": "6:58 pm", "wf-kite-n8n-dunning-email": "7:15 am",
  "wf-kite-make-mrr-to-google-sheets": "9:00 am", "wf-kite-zapier-churn-survey": "Monday",
};

/** The message the team actually saw, inline where it broke (#603). */
const BROKEN: Record<string, { where: string; text: string; bad: string }> = {
  "wf-acme-n8n-send-invoice": { where: "Slack #billing", text: "Invoice total: ", bad: "undefined" },
  "wf-bloom-n8n-plan-invoice-to-xero": { where: "Xero", text: "Plan total: ", bad: "null" },
  "wf-kite-make-mrr-to-google-sheets": { where: "the board sheet", text: "MRR: ", bad: "NaN" },
};

/** One automation; a broken one shows the message the team saw and the fix. */
type Stagger = { className: string; style: { animationDelay: string } };

function Row({ w, risky, first, runs, stagger }: { w: Workflow; risky: boolean; first: boolean; runs?: WatchRun[]; stagger: Stagger }) {
  const broken = BROKEN[w._id];
  const mark = <span className={`${styles.mark} ${styles["pf_" + w.platform]}`}>{PLATFORM[w.platform]}</span>;
  if (!risky)
    return (
      <li className={`${styles.row} ${stagger.className}`} style={stagger.style}>
        {mark}
        <span className={styles.what}>{SAYS[w._id] ?? w.name}</span>
        <span className={styles.status}><span className={styles.gHeld} aria-hidden="true">✓</span> ran fine</span>
        <span className={styles.meta}>
          {w.client} · last ran {LAST_RAN[w._id] ?? "today"}
        </span>
        <span className={styles.thread}><RunThread runs={runs ?? []} /></span>
      </li>
    );
  return (
    <li className={`${styles.need} ${stagger.className}`} style={stagger.style}>
      <div className={styles.needHead}>
        {mark}
        <p className={styles.needWhat}>
          <b>{SAYS[w._id] ?? w.name}</b> for {w.client} broke — it has sent this in {broken?.where ?? "its channel"} since Tuesday:
        </p>
        <span className={styles.status}><span className={styles.gTorn} aria-hidden="true">✗</span> broken</span>
      </div>
      {broken && (
        <p className={styles.msg} role="img" aria-label={`Message in ${broken.where}: ${broken.text}${broken.bad}`}>
          {broken.text}<b className={styles.badTxt}>{broken.bad}</b>
        </p>
      )}
      <div className={styles.actions}>
        <Link className={styles.primary} {...(first ? { "data-primary": true } : {})} to="/approve">See the fix</Link>
        <p className={styles.note}>Mend has already tested it on recorded runs.</p>
      </div>
      <div className={styles.thread}><RunThread runs={runs ?? []} /></div>
    </li>
  );
}

/** Workflow list — platform, client and at-risk filters live in the URL so a filtered view is shareable. */
export function Workflows({ workflows = WORKFLOWS, atRisk = AT_RISK, example = true, threads = {}, watch = demoWatch }: { workflows?: Workflow[]; atRisk?: ReadonlySet<string>; example?: boolean; threads?: Record<string, WatchRun[]>; watch?: WatchSummary | null }) {
  const [params, setParams] = useSearchParams();
  const platform = params.get("platform") ?? "";
  const client = params.get("client") ?? "";
  const riskOnly = params.get("risk") === "1";

  const clients = [...new Set(workflows.map((w) => w.client))].sort();
  const rows = workflows.filter(
    (w) => (!platform || w.platform === platform) && (!client || w.client === client) && (!riskOnly || atRisk.has(w._id)),
  );
  const needing = rows.filter((w) => atRisk.has(w._id));
  const calm = rows.filter((w) => !atRisk.has(w._id));
  // #988: rows rise in 20ms apart as the list first shows, need-fixing first.
  const { row } = useStagger();

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  };

  return (
    <section>
      <h1 className={styles.title}>Workflows</h1>
      <p className={styles.lede}>
        The automations Mend watches for the team.{example ? <> <span className="ex">Example data</span></> : null}
      </p>
      <div className={styles.filters}>
        <label className={styles.filter}>
          Platform
          <select className={styles.select} value={platform} onChange={(e) => set("platform", e.target.value)}>
            <option value="">All platforms</option>
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {PLATFORM[p]}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.filter}>
          Client
          <select className={styles.select} value={client} onChange={(e) => set("client", e.target.value)}>
            <option value="">All clients</option>
            {clients.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <div className={styles.segField}>
          <span className={styles.filterName} id="wf-show">Show</span>
          <div className={styles.seg} role="group" aria-labelledby="wf-show">
            <button type="button" className={`${styles.segBtn} ${riskOnly ? "" : styles.segOn}`} aria-pressed={!riskOnly} onClick={() => set("risk", "")}>
              All
            </button>
            <button type="button" className={`${styles.segBtn} ${riskOnly ? styles.segOn : ""}`} aria-pressed={riskOnly} onClick={() => set("risk", "1")}>
              Need fixing
            </button>
          </div>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className={styles.empty}>No workflows match these filters.</p>
      ) : (
        <div className={styles.split}>
          <div>
            {needing.length > 0 && <h2 className={styles.group}>Need fixing</h2>}
            {needing.length > 0 && (
              <ul className={styles.autos}>
                {needing.map((w, i) => <Row key={w._id} w={w} risky first={i === 0} runs={threads[w._id]} stagger={row(i)} />)}
              </ul>
            )}
            {riskOnly ? (
              <p className={styles.caughtUp}><span className={styles.gHeld} aria-hidden="true">✓</span> All caught up — everything else ran fine.</p>
            ) : (
              <>
                {calm.length > 0 && <h2 className={styles.group}>Ran fine</h2>}
                {calm.length > 0 && (
                  <ul className={styles.autos}>
                    {calm.map((w, i) => <Row key={w._id} w={w} risky={false} first={false} runs={threads[w._id]} stagger={row(needing.length + i)} />)}
                  </ul>
                )}
              </>
            )}
          </div>
          <WatchAside watch={watch} />
        </div>
      )}
    </section>
  );
}

/** The /workflows route: the workspace's workflows and impacts, live over /api/events (#640). */
export function WorkflowsPage() {
  const { data: workflows, state } = useWorkflows(WORKFLOWS);
  const { data: impacts, state: impactState, reload } = useImpacts([]);
  const { data: watch } = useWatchSummary(demoWatch);
  useLive(reload);
  const atRisk = impactState === "live" ? new Set(impacts.map((i) => i.workflowId)) : AT_RISK;
  const example = state === "fixture";
  const shownWatch = example ? demoWatch : watch;
  return <Workflows workflows={workflows} atRisk={atRisk} example={example} threads={example ? demoThreads : watch?.threads ?? {}} watch={shownWatch} />;
}
