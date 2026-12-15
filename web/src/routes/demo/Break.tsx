import { Fragment, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { demoChange, demoFix, demoImpacts, demoProof, demoWorkflows } from "../../fixtures/demo.ts";
import { apiPost } from "../../lib/api.ts";
import { useApi } from "../../lib/useApi.ts";
import { FlowCanvas } from "../../components/flow/FlowCanvas.tsx";
import { EvidenceTimeline } from "../../components/evidence/EvidenceTimeline.tsx";
import { EventRail, type AtlasFrame } from "../../components/rail/EventRail.tsx";
import { ShowQuery, type Memory } from "../../components/query/ShowQuery.tsx";
import { GateChips, type FixGate } from "../../components/gate/GateChips.tsx";
import { RequireRole } from "../../components/product/RoleGate.tsx";
import styles from "./Break.module.css";

/* Fixture writes so the rail still drips on a stage with no live Atlas (#667). */
const railFixture: AtlasFrame[] = [
  { coll: "incidents", op: "update", id: "chg-stripe-basil", at: "2026-12-15T09:14:00Z" },
  { coll: "impacts", op: "insert", id: "impact-stripe", at: "2026-12-15T09:15:00Z" },
  { coll: "matches", op: "insert", id: "match-structural", at: "2026-12-15T09:16:00Z" },
  { coll: "proofs", op: "insert", id: "proof-stripe-basil", at: "2026-12-15T09:19:00Z" },
];

const memoryFixture: Memory = {
  incidentId: demoChange._id,
  method: "rankFusion",
  note: "Mend ranked every fix it knows for this break; remapping the field won.",
  pipelines: {
    $vectorSearch: { index: "fixes", path: "embedding", limit: 10 },
  },
  top: [
    { fixId: demoFix._id, workflowId: demoFix.workflowId, summary: "Read the subscription from its new location", score: 0.912, label: "structural" },
  ],
  matchedFix: { fixId: demoFix._id },
};

/** Mono text that may wrap only at . { } [ ] / separators — never mid-word (#744). */
function Mono({ text }: { text: string }) {
  const parts = text.split(/(?<=[.{}[\]\/])/g);
  return <>{parts.map((p, i) => <Fragment key={i}>{p}{i < parts.length - 1 ? <wbr /> : null}</Fragment>)}</>;
}

export function Break() {
  const { data: workflows } = useApi("/api/workflows", demoWorkflows);
  const { data: impacts } = useApi("/api/impacts", demoImpacts);
  // #729: the auto-fix gate rides on the incident doc; no fixture — until the
  // engine sends one, the card below renders nothing.
  const { data: incident } = useApi<{ gate?: FixGate }>(`/api/incidents/${demoChange._id}`, {});
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const approve = async () => {
    setBusy(true);
    await apiPost("/api/approvals", { proofId: demoProof._id, by: "demo" }).catch(() => undefined);
    navigate("/fixed");
  };

  const impact = impacts.find((i) => i.workflowId === demoFix.workflowId) ?? impacts[0];
  const wf = workflows.find((w) => w._id === impact?.workflowId);
  const nodes = [
    { label: "Trigger", sub: "schedule" },
    { label: "Vendor API", sub: "Stripe", mark: wf?.platform },
    { label: "Format", sub: impact?.node ?? "Read invoice", mark: wf?.platform },
    { label: "Slack", sub: "#renewals" },
  ];

  return (
    <section className={styles.page}>
      <Link className={styles.back} to="/">← Home</Link>
      <div className={styles.head}>
        <h1 className={styles.h1}>Your renewal alerts have said “undefined” since Tuesday.</h1>
        <p className="lede">Mend found the break, matched a fix, and proved it on real runs. One tap applies it.</p>
      </div>

      <FlowCanvas nodes={nodes} failEdge={2} note="This is where the subscription id went missing." />

      <div className={styles.grid}>
        <aside className={styles.inspector} aria-label="The field-level diff">
          <p className="label">The field that broke</p>
          <pre className={styles.diff}>
<span className={styles.minus}>- <Mono text={"{{ $json.subscription }}"} /></span>
<span className={styles.plus}>+ <Mono text={"{{ $json.parent.subscription_details.subscription }}"} /></span>
          </pre>
          <div className={styles.payloads}>
            <div className={styles.payloadBox}>
              <span className={styles.payloadLabel}>Last good payload</span>
              <code><Mono text={'{ "invoice.subscription": "sub_1N7Qp" }'} /></code>
            </div>
            <div className={styles.payloadBox}>
              <span className={styles.payloadLabel}>Since Tuesday</span>
              <code><Mono text={'{ "invoice.subscription": '} /><b>undefined</b><Mono text={" }"} /></code>
            </div>
          </div>
          <div className="msg" role="img" aria-label="Before: Renewal due: undefined">
            <span className="av" aria-hidden="true">R</span>
            <p className="who">Renewals alert <small>Today 8:00 am</small></p>
            <p className="say">Renewal due: <span className="bad">undefined</span></p>
          </div>
          <div className="msg" role="img" aria-label="After: Renewal due: Acme Ltd, £1,200, 14 Dec">
            <span className="av" aria-hidden="true">R</span>
            <p className="who">Renewals alert <small>Tomorrow 8:00 am</small></p>
            <p className="say">Renewal due: <span className="good">Acme Ltd · £1,200 · 14 Dec</span></p>
          </div>
        </aside>

        <section className={styles.wall} aria-label="Mend fixing it, live">
          <p className="label">Mend fixing it, live</p>
          <EvidenceTimeline />
          <EventRail fixture={railFixture} />
          <GateChips gate={incident.gate} />
          <div className={styles.actionBar}>
            <div className={styles.actions}>
              {/* The decision itself is engineer+; a viewer can still walk away (#259). */}
              <RequireRole min="engineer">
                <button className="btn primary" type="button" onClick={approve} disabled={busy}>
                  {busy ? "Applying…" : "Approve fix"}
                </button>
              </RequireRole>
              <button className="btn ghost" type="button" onClick={() => navigate("/")}>Not now</button>
            </div>
            <p className={styles.after}>You can undo it for 10 minutes after.</p>
          </div>
        </section>
      </div>

      <details className={styles.details}>
        <summary className={styles.detailsSummary}>Show details — the technical proof</summary>
        <ShowQuery incidentId={demoChange._id} fixture={memoryFixture} />
      </details>
    </section>
  );
}
