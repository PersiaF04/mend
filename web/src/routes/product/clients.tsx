import { Link, useSearchParams } from "react-router-dom";
import type { Client, Workflow } from "@core/types";
import { ClientDetail } from "./client-detail.tsx";
import styles from "./clients.module.css";

// TODO: wire GET /api/clients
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

/** One card per client; exported so tests can pass filtered fixtures. */
export function ClientList({ clients, workflows }: { clients: Client[]; workflows: Workflow[] }) {
  if (clients.length === 0)
    return (
      <p className={styles.empty}>
        No clients yet — <Link to="/onboarding/client">add your first client</Link>
      </p>
    );
  return (
    <ul className={styles.list}>
      {clients.map((c) => {
        const wfs = workflows.filter((w) => w.client === c.name);
        const risk = wfs.filter((w) => AT_RISK.has(w._id)).length;
        return (
          <li key={c._id}>
            <Link className={styles.card} to={`/clients?id=${c._id}`}>
              <span className={styles.cardName}>{c.name}</span>
              <span className={styles.cardMeta}>
                {wfs.length} workflows · {risk} at risk
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function Clients() {
  const [params] = useSearchParams();
  const client = CLIENTS.find((c) => c._id === params.get("id"));
  if (client)
    return <ClientDetail client={client} workflows={WORKFLOWS.filter((w) => w.client === client.name)} atRisk={AT_RISK} />;
  return (
    <section>
      <header className={styles.head}>
        <h1 className={styles.title}>Clients</h1>
        <Link className={styles.primary} to="/onboarding/client">
          Add a client
        </Link>
      </header>
      <ClientList clients={CLIENTS} workflows={WORKFLOWS} />
    </section>
  );
}
