import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { demoImpacts, demoWorkflows } from "../../fixtures/demo.ts";
import { useImpacts, useWorkflows } from "../../lib/hooks.ts";
import { useLive } from "../../lib/useEvents.ts";
import styles from "./Map.module.css";

const PLATFORMS = ["n8n", "make", "zapier"] as const;

export function Map() {
  const { data: workflows } = useWorkflows(demoWorkflows);
  const { data: impacts, reload } = useImpacts(demoImpacts);
  useLive(reload);
  const hits = new Set(impacts.map((i) => i.workflowId));
  const clients = [...new Set(workflows.map((w) => w.client))];

  return (
    <section className={styles.page}>
      <div className={styles.head}>
        <h1 className={styles.h1}>
          Stripe's change will break {hits.size} of your client automations. Mend has a tested fix for all {hits.size}.
        </h1>
        <p className="lede">
          Nothing has broken yet. Mend checked all {workflows.length} automations across your three clients
          before Stripe's change reaches them.
        </p>
      </div>

      <div className={styles.map} role="table" aria-label="Affected automations by client and platform">
        {clients.map((client, ci) => (
          <div className={styles.client} role="row" key={client}>
            <h2 role="rowheader">{client}</h2>
            {PLATFORMS.map((platform, pi) => {
              const wf = workflows.find((w) => w.client === client && w.platform === platform);
              const state = !wf ? "empty" : hits.has(wf._id) ? "hit" : "ok";
              return (
                <div
                  className={`${styles.cell} ${styles[state]}`}
                  role="cell"
                  style={{ "--d": `${(ci * 3 + pi) * 0.1}s` } as CSSProperties}
                  key={platform}
                >
                  <span className={styles.plat}>{platform}</span>
                  <span className={styles.flow}>{wf?.name ?? "Not used"}</span>
                  <span className={styles.st}>{state === "hit" ? "Will break" : state === "ok" ? "Fine" : "—"}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <p className={styles.proof}>Tested on last month's real invoices: all {hits.size} come out right.</p>

      <div className={styles.go}>
        <Link className="btn primary" to="/break">See the fix Mend tested</Link>
        <Link className={styles.qr} to="/ship">
          <span className={styles.qrBox} aria-hidden="true">QR</span>
          <span>Scan to ship the change<br /><small>the QR points here at showtime</small></span>
        </Link>
      </div>

      <details>
        <summary className={styles.summary}>Details</summary>
        <div className={styles.tech}>
          <p>
            Stripe API version <code>2025-03-31.basil</code> removed <code>invoice.subscription</code>.
            Mend matched every workflow definition against the removed field.
          </p>
          <p>
            n8n definitions come from the live n8n API; Make and Zapier are checked against recorded definitions for this demo.
          </p>
        </div>
      </details>
    </section>
  );
}
