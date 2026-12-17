import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Approval, Fix, Proof } from "@core/types";
import { demoApproval, demoImpacts, demoWorkflows } from "../../fixtures/demo.ts";
import { apiGet, apiPost } from "../../lib/api.ts";
import { useApprovals, useImpacts, useWorkflows } from "../../lib/hooks.ts";
import { relativeTime } from "../../lib/time.ts";
import { RequireRole } from "../../components/product/RoleGate.tsx";
import { useStagger } from "../../components/motion/index.ts";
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
  /** The change whose parked incident holds the proof; its own endpoint takes both decisions. */
  changeId?: string;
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

/** The slice of GET /api/incidents/:changeId this page reads: the approval request parked in it. */
interface IncidentView {
  status?: string;
  pending?: { changeId?: string; patch?: Fix; proof?: Proof };
}

const decided = (a: Approval) =>
  `${a.decision === "approved" ? "Approved" : "Rejected"} by ${a.by} · ${a.channel} · ${relativeTime(a.decidedAt)}`;

export function Approvals() {
  const { data: approvalsData, state: approvalsState } = useApprovals([demoApproval]);
  const { data: impacts, state: impactsState } = useImpacts(demoImpacts);
  const { data: workflows } = useWorkflows(demoWorkflows);
  const approvals = approvalsData.approvals;
  const [done, setDone] = useState<Record<string, "approved" | "rejected">>({});
  const [busy, setBusy] = useState<string | null>(null);
  // #988: the queue then the decided rows rise in 20ms apart as they first show.
  const { row } = useStagger();
  const rise = (base: string, i: number) => {
    const s = row(i);
    return { className: `${base} ${s.className}`, style: s.style };
  };

  const workflow = (id: string) => workflows.find((w) => w._id === id);
  const impact = (id: string) => impacts.find((i) => i.workflowId === id);
  const clientOf = (id: string) => workflow(id)?.client ?? impact(id)?.client ?? id;
  const nameOf = (id: string) => workflow(id)?.name ?? impact(id)?.node ?? id;

  // The API has no "pending" list (#877): a proved-but-undecided fix sits parked
  // in its incident's approval request. Read /api/incidents for every change the
  // impacts name and keep the ones still waiting_for_approval.
  const [parked, setParked] = useState<{ changeId?: string; patch?: Fix; proof: Proof }[]>([]);
  const [incidentsDown, setIncidentsDown] = useState(false);
  useEffect(() => {
    if (impactsState !== "live") return;
    let alive = true;
    const ids = [...new Set(impacts.map((i) => i.changeId))];
    Promise.all(ids.map((id) => apiGet<IncidentView>(`/api/incidents/${id}`).catch(() => null))).then((views) => {
      if (!alive) return;
      // Every incident read failing means the queue can't be known — the fixture stands in.
      if (ids.length > 0 && views.every((v) => v === null)) return setIncidentsDown(true);
      setIncidentsDown(false);
      setParked(
        views.flatMap((v, i) =>
          v?.status === "waiting_for_approval" && v.pending?.proof
            ? [{ changeId: v.pending.changeId ?? ids[i]!, patch: v.pending.patch, proof: v.pending.proof }]
            : [],
        ),
      );
    });
    return () => {
      alive = false;
    };
  }, [impacts, impactsState]);

  // A decided row names the client and links the proof: each approval's proof
  // resolves the workflow (and so the client) behind it.
  const [proofs, setProofs] = useState<Record<string, Proof>>({});
  useEffect(() => {
    if (approvalsState !== "live") return;
    let alive = true;
    const ids = [...new Set(approvals.map((a) => a.proofId))];
    Promise.all(ids.map((id) => apiGet<Proof>(`/api/proofs/${id}`).catch(() => null))).then((list) => {
      if (alive) setProofs(Object.fromEntries(list.flatMap((p) => (p ? [[p._id, p] as const] : []))));
    });
    return () => {
      alive = false;
    };
  }, [approvals, approvalsState]);

  const livePending: Pending[] = parked.map(({ changeId, patch, proof }) => ({
    proofId: proof._id,
    fixId: proof.fixId,
    client: clientOf(proof.workflowId),
    workflow: nameOf(proof.workflowId),
    summary: patch?.summary ?? `Mend's proved fix for ${nameOf(proof.workflowId)}`,
    passed: proof.passed,
    runs: proof.runs.length,
    ...(changeId && { changeId }),
  }));

  const decidedIds = new Set(approvals.map((a) => a.proofId));
  // The fixture queue only stands in while the API can't be read — labelled "Example data".
  const example = impactsState === "fixture" || incidentsDown;
  const waiting = (impactsState === "live" && !incidentsDown ? livePending : PENDING).filter(
    (p) => !decidedIds.has(p.proofId) && !done[p.proofId],
  );

  const decide = async (p: Pending, approved: boolean) => {
    setBusy(p.proofId);
    // A parked incident takes both decisions on its own endpoint; /api/approvals
    // only ever approves, so it stays the call for an item with no incident.
    const call = p.changeId
      ? apiPost(`/api/incidents/${p.changeId}/decision`, { approved, by: "inbox" })
      : apiPost("/api/approvals", { proofId: p.proofId, approved, by: "inbox" });
    await call.catch(() => undefined);
    setDone((d) => ({ ...d, [p.proofId]: approved ? "approved" : "rejected" }));
    setBusy(null);
  };

  /** A decided row's link text: "client · workflow" once its proof resolves, else the fix id. */
  const labelOf = (a: Approval): string => {
    const wf = proofs[a.proofId] && workflow(proofs[a.proofId].workflowId);
    return wf ? `${wf.client} · ${wf.name}` : a.fixId;
  };

  return (
    <section className={styles.page}>
      <p className="label">Mend</p>
      <h1 className={styles.h1}>Approvals</h1>
      <p className={styles.say}>Every fix waits for a person. Nothing ships on its own.</p>

      <h2 className={styles.h2}>Waiting on you {example && <span className="ex">Example data</span>}</h2>
      {waiting.length === 0 && <p className={styles.empty}>Nothing waiting — the queue is clear.</p>}
      <ul className={styles.queue}>
        {waiting.map((p, i) => (
          <li {...rise(styles.card, i)} key={p.proofId}>
            <p className={styles.pid}>{p.proofId}</p>
            <p className={styles.who}>
              {p.client} · {p.workflow}
            </p>
            <p className={styles.summary}>{p.summary}</p>
            <p className={styles.proof}>
              Tested on recorded runs: <b>{p.passed}/{p.runs} come out right.</b>
            </p>
            {/* Viewers see the queue; only engineer+ decides (#259). The queue's
                top Approve is the screen's one primary; the rest stay ghost. */}
            <RequireRole min="engineer">
              <div className={styles.actions}>
                <button
                  className={i === 0 ? "btn primary" : "btn ghost"}
                  {...(i === 0 ? { "data-primary": true } : {})}
                  type="button"
                  disabled={busy === p.proofId}
                  onClick={() => decide(p, true)}
                >
                  {busy === p.proofId ? "Sending…" : "Approve"}
                </button>
                <button className="btn ghost" type="button" disabled={busy === p.proofId} onClick={() => decide(p, false)}>
                  Reject
                </button>
              </div>
            </RequireRole>
          </li>
        ))}
      </ul>

      <h2 className={styles.h2}>Decided {approvalsState === "fixture" && <span className="ex">Example data</span>}</h2>
      <ul className={styles.decided}>
        {approvals.map((a, i) => (
          <li {...rise(styles.row, waiting.length + i)} key={a._id}>
            <span className={a.decision === "approved" ? styles.ok : styles.no} aria-hidden="true">
              {a.decision === "approved" ? "✓" : "✗"}
            </span>
            <span className={styles.rowText}>
              <Link className={styles.rowLink} to={`/approve?proof=${encodeURIComponent(a.proofId)}`}>
                <b>{labelOf(a)}</b>
              </Link>
              <small>
                <code className={styles.pid}>{a.proofId}</code> · {decided(a)}
              </small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
