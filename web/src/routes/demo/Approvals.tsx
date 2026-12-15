import { useState } from "react";
import type { Approval } from "@core/types";
import { demoApproval } from "../../fixtures/demo.ts";
import { apiPost } from "../../lib/api.ts";
import { useApi } from "../../lib/useApi.ts";
import { RequireRole } from "../../components/product/RoleGate.tsx";
import styles from "./Approvals.module.css";

/** One fix Mend has proved and is waiting on a person for. */
interface Pending {
  proofId: string;
  fixId: string;
  client: string;
  workflow: string;
  summary: string;
  passed: number;
  runs: number;
}

/** Fixture pending items so the inbox never renders empty when /api is unreachable. */
const PENDING: Pending[] = [
  {
    proofId: "proof-bronte-zapier-structural",
    fixId: "fix-bronte-zapier-structural",
    client: "Brontë Bakery",
    workflow: "Unpaid invoice reminders",
    summary: "Read the subscription id from its new Stripe location.",
    passed: 12,
    runs: 12,
  },
];

const decided = (a: Approval) => `${a.decision === "approved" ? "Approved" : "Rejected"} by ${a.by} · ${a.channel}`;

export function Approvals() {
  const { data } = useApi("/api/approvals", { approvals: [demoApproval] });
  const [done, setDone] = useState<Record<string, "approved" | "rejected">>({});
  const [busy, setBusy] = useState<string | null>(null);
  const approvals = data.approvals;
  const decidedIds = new Set(approvals.map((a) => a.proofId));
  const waiting = PENDING.filter((p) => !decidedIds.has(p.proofId) && !done[p.proofId]);

  const decide = async (p: Pending, approved: boolean) => {
    setBusy(p.proofId);
    await apiPost("/api/approvals", { proofId: p.proofId, approved, by: "inbox" }).catch(() => undefined);
    setDone((d) => ({ ...d, [p.proofId]: approved ? "approved" : "rejected" }));
    setBusy(null);
  };

  return (
    <section className={styles.page}>
      <p className="label">Mend</p>
      <h1 className={styles.h1}>Approvals</h1>
      <p className={styles.say}>Every fix waits for a person. Nothing ships on its own.</p>

      <h2 className={styles.h2}>Waiting on you</h2>
      {waiting.length === 0 && <p className={styles.empty}>Nothing waiting — the queue is clear.</p>}
      {waiting.map((p) => (
        <div className={styles.card} key={p.proofId}>
          <p className={styles.who}>
            {p.client} · {p.workflow}
          </p>
          <p className={styles.summary}>{p.summary}</p>
          <p className={styles.proof}>
            Tested on recorded runs: <b>{p.passed}/{p.runs} come out right.</b>
          </p>
          {/* Viewers see the queue; only engineer+ decides (#259). */}
          <RequireRole min="engineer">
            <div className={styles.actions}>
              <button className="btn primary" type="button" disabled={busy === p.proofId} onClick={() => decide(p, true)}>
                {busy === p.proofId ? "Sending…" : "Approve"}
              </button>
              <button className="btn ghost" type="button" disabled={busy === p.proofId} onClick={() => decide(p, false)}>
                Reject
              </button>
            </div>
          </RequireRole>
        </div>
      ))}

      <h2 className={styles.h2}>Decided</h2>
      {approvals.map((a) => (
        <div className={styles.row} key={a._id}>
          <span className={a.decision === "approved" ? styles.ok : styles.no} aria-hidden="true">
            {a.decision === "approved" ? "✓" : "✕"}
          </span>
          <span className={styles.rowText}>
            <b>{a.fixId}</b>
            <small>{decided(a)}</small>
          </span>
        </div>
      ))}
    </section>
  );
}
