import { Link, useSearchParams } from "react-router-dom";
import type { Platform, Workflow } from "@core/types";
import { useImpacts, useWatchSummary, useWorkflows, type WatchRun, type WatchSummary } from "../../lib/hooks.ts";
import { useLive } from "../../lib/useEvents.ts";
import { demoThreads, demoWatch } from "../../fixtures/demo.ts";
import { RunThread } from "../../components/RunThread.tsx";
import { WatchAside } from "../../components/product/WatchAside.tsx";
import { PLATFORM } from "./clients.tsx";
import listStyles from "./clients.module.css";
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
function Row({ w, risky, first, runs }: { w: Workflow; risky: boolean; first: boolean; runs?: WatchRun[] }) {
  const broken = BROKEN[w._id];
  if (!risky)
    return (
      <li className={listStyles.auto}>
        <span className={listStyles["mark_" + w.platform]}>{PLATFORM[w.platform]}</span>
        <span className={listStyles.autoWhat}>{SAYS[w._id] ?? w.name}</span>
        <span className={listStyles.autoMeta}>
          {w.client} · Last ran {LAST_RAN[w._id] ?? "today"} · <b className={listStyles.heldTxt}>Healthy</b>
        </span>
        <span className={listStyles.autoThread}><RunThread runs={runs ?? []} /></span>
      </li>
    );
  return (
    <li className={listStyles.need}>
      <p className={listStyles.needWhat}>
        <span className={listStyles["mark_" + w.platform]}>{PLATFORM[w.platform]}</span>{" "}
        <b>{SAYS[w._id] ?? w.name}</b> for {w.client} broke — it has sent this in {broken?.where ?? "its channel"} since Tuesday:
      </p>
      {broken && (
        <div className={listStyles.msg} role="img" aria-label={`Message: ${broken.text}${broken.bad}`}>
          <span className={listStyles.av} aria-hidden="true">{w.client[0]}</span>
          <p className={listStyles.who}>{w.name} <small>Today 8:00 am</small></p>
          <p className={listStyles.say}>{broken.text}<span className={listStyles.badTxt}>{broken.bad}</span></p>
        </div>
      )}
      <div className={listStyles.actions}>
        <Link className={listStyles.primary} {...(first ? { "data-primary": true } : {})} to="/approve">See the fix</Link>
        <p className={listStyles.note}>Mend has already tested it on recorded runs.</p>
      </div>
      <div className={styles.needThread}><RunThread runs={runs ?? []} /></div>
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
        The automations Mend watches for the team.{example ? <> <span className={listStyles.ex}>Example data</span></> : null}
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
        <label className={styles.toggle}>
          <input type="checkbox" checked={riskOnly} onChange={(e) => set("risk", e.target.checked ? "1" : "")} />
          Need fixing only
        </label>
      </div>
      {rows.length === 0 ? (
        <p className={styles.empty}>No workflows match these filters.</p>
      ) : (
        <div className={styles.split}>
          <div>
            {needing.length > 0 && <h2 className={listStyles.calmTitle}>Need fixing</h2>}
            <ul className={listStyles.autos}>
              {needing.map((w, i) => <Row key={w._id} w={w} risky first={i === 0} runs={threads[w._id]} />)}
            </ul>
            {calm.length > 0 && <h2 className={listStyles.calmTitle}>Ran fine</h2>}
            <ul className={listStyles.autos}>
              {calm.map((w) => <Row key={w._id} w={w} risky={false} first={false} runs={threads[w._id]} />)}
            </ul>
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
