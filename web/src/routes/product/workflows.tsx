import { useSearchParams } from "react-router-dom";
import type { Platform, Workflow } from "@core/types";
import styles from "./workflows.module.css";

const PLATFORMS: readonly Platform[] = ["n8n", "make", "zapier"];
const NAMES: Record<Platform, string> = { n8n: "n8n", make: "Make", zapier: "Zapier" };

// TODO: wire GET /api/workflows — the product API (#149) has no workflow route yet.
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

// TODO: wire GET /api/impacts — a workflow is at risk while an open impact names it.
const AT_RISK: ReadonlySet<string> = new Set(["wf-acme-n8n-send-invoice", "wf-bloom-n8n-plan-invoice-to-xero", "wf-kite-make-mrr-to-google-sheets"]);

/** Workflow list — platform, client and at-risk filters live in the URL so a filtered view is shareable. */
export function Workflows({ workflows = WORKFLOWS, atRisk = AT_RISK }: { workflows?: Workflow[]; atRisk?: ReadonlySet<string> }) {
  const [params, setParams] = useSearchParams();
  const platform = params.get("platform") ?? "";
  const client = params.get("client") ?? "";
  const riskOnly = params.get("risk") === "1";

  const clients = [...new Set(workflows.map((w) => w.client))].sort();
  const rows = workflows.filter(
    (w) => (!platform || w.platform === platform) && (!client || w.client === client) && (!riskOnly || atRisk.has(w._id)),
  );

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
        {rows.length} of {workflows.length} workflows
      </p>
      <div className={styles.filters}>
        <label className={styles.filter}>
          Platform
          <select className={styles.select} value={platform} onChange={(e) => set("platform", e.target.value)}>
            <option value="">All platforms</option>
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {NAMES[p]}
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
          At risk only
        </label>
      </div>
      {rows.length === 0 ? (
        <p className={styles.empty}>No workflows match these filters.</p>
      ) : (
        <ul className={styles.list}>
          {rows.map((w) => (
            <li className={atRisk.has(w._id) ? styles.rowRisk : styles.row} key={w._id}>
              <span className={styles.rowName}>
                {w.name}
                {atRisk.has(w._id) && <span className={styles.risk}>at risk</span>}
              </span>
              <span className={styles.rowMeta}>
                {w.client} · {NAMES[w.platform]} · v{w.version}
                {w.vendors.length > 0 && ` · ${w.vendors.join(", ")}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
