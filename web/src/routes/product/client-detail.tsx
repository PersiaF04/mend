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
    </section>
  );
}
