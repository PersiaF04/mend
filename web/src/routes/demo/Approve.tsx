import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Fix } from "@core/types";
import { demoFix, demoProof, demoWatch, demoWorkflows } from "../../fixtures/demo.ts";
import { apiPost } from "../../lib/api.ts";
import { useApi } from "../../lib/useApi.ts";
import { useProof, useWatchSummary, useWorkflows, type WatchRun } from "../../lib/hooks.ts";
import { ProofReplay } from "../../components/proof/ProofReplay.tsx";
import { RequireRole } from "../../components/product/RoleGate.tsx";
import styles from "./Approve.module.css";

const FIXED_TEXT = "Acme Ltd · £1,200 · 14 Dec";

/** A run whose posted message is intact — a torn run keeps "undefined" out of the preview. */
const good = (r: WatchRun | undefined): r is WatchRun & { outputText: string } => !!r?.ok && !!r.outputText;

export function Approve() {
  const [params] = useSearchParams();
  const proofId = params.get("proof") ?? params.get("p") ?? demoProof._id;
  const { data, state: proofState } = useProof(proofId, demoProof);
  const proof = data ?? demoProof;
  const fixId = params.get("fix") ?? params.get("f") ?? proof.fixId;
  // Same contract as /api/proofs/:id — fixture copy until the route is served.
  const { data: fix, state: fixState } = useApi<Fix>(`/api/fixes/${encodeURIComponent(fixId)}`, demoFix);
  const { data: workflows } = useWorkflows(demoWorkflows);
  const { data: watch, state: watchState } = useWatchSummary(demoWatch);
  const [decision, setDecision] = useState<"pending" | "approved" | "rejected">("pending");
  const [busy, setBusy] = useState(false);
  // The proof replays in front of you first; Approve only lights up when every
  // real alert has flipped to the fixed text.
  const [armed, setArmed] = useState(false);

  const wf = workflows.find((w) => w._id === proof.workflowId);
  // What the same alert posts when healthy — the text the fix restores: the recorded
  // message of a run the proof replayed, else the workflow's latest good one.
  const thread = watch.threads?.[proof.workflowId] ?? [];
  const byRunId = new Map(thread.map((r) => [r.runId, r] as const));
  const liveAfter =
    proof.runs.map((r) => byRunId.get(r.runId)).find(good)?.outputText ??
    [...thread].reverse().find(good)?.outputText ??
    watch.recent.filter((r) => r.client === wf?.client).find(good)?.outputText;
  const after = (watchState === "live" ? liveAfter : undefined) ?? FIXED_TEXT;

  const decide = async (approved: boolean) => {
    setBusy(true);
    await apiPost("/api/approvals", { proofId: proof._id, approved, by: "phone" }).catch(() => undefined);
    setDecision(approved ? "approved" : "rejected");
    setBusy(false);
  };

  const fixture = proofState === "fixture" || fixState === "fixture";

  return (
    <section className={styles.page}>
      <div className={styles.card}>
        <p className="label">Mend</p>
        <h1 className={styles.h1}>Fix {wf?.name ?? "automation"} for {wf?.client ?? "your client"}</h1>
        <p className={styles.say}>{fix.summary}</p>
        <div className="msg" role="img" aria-label={`After the fix: ${after}`}>
          <span className="av" aria-hidden="true">R</span>
          <p className="who">{wf?.name ?? "Alert"} <small>Tomorrow 8:00 am</small></p>
          <p className="say"><span className="good">{after}</span></p>
        </div>
        <ProofReplay runs={proof.runs} before="undefined" after={after} onDone={() => setArmed(true)} />
        <p className={styles.meta}>
          Fix {fixId} · Proof {proof._id}
          {fixture ? <> <span className="ex">Example data</span></> : null}
        </p>
        {decision === "pending" ? (
          /* A viewer watches the proof but the decision stays an engineer's (#259). */
          <RequireRole min="engineer">
            <div className={styles.actions}>
              <button className="btn primary" type="button" disabled={busy || !armed} onClick={() => decide(true)}>
                {busy ? "Sending…" : armed ? "Approve" : "Approve — checking the proof first"}
              </button>
              <button className="btn ghost" type="button" disabled={busy} onClick={() => decide(false)}>
                Reject
              </button>
            </div>
          </RequireRole>
        ) : (
          <p className={styles.done} role="status">
            {decision === "approved" ? "Approved — Mend is applying it now." : "Rejected — nothing changes."}
          </p>
        )}
      </div>
    </section>
  );
}
