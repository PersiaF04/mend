import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { demoFix, demoProof } from "../../fixtures/demo.ts";
import { apiPost } from "../../lib/api.ts";
import { useApi } from "../../lib/useApi.ts";
import { ProofReplay } from "../../components/proof/ProofReplay.tsx";
import { RequireRole } from "../../components/product/RoleGate.tsx";
import styles from "./Approve.module.css";

const FIXED_TEXT = "Acme Ltd · £1,200 · 14 Dec";

export function Approve() {
  const [params] = useSearchParams();
  const proofId = params.get("proof") ?? demoProof._id;
  const { data: proof } = useApi(`/api/proofs/${proofId}`, demoProof);
  const [decision, setDecision] = useState<"pending" | "approved" | "rejected">("pending");
  const [busy, setBusy] = useState(false);
  // The proof replays in front of you first; Approve only lights up when every
  // real alert has flipped to the fixed text.
  const [armed, setArmed] = useState(false);

  const decide = async (approved: boolean) => {
    setBusy(true);
    await apiPost("/api/approvals", { proofId: proof._id, approved, by: "phone" }).catch(() => undefined);
    setDecision(approved ? "approved" : "rejected");
    setBusy(false);
  };

  return (
    <section className={styles.page}>
      <div className={styles.card}>
        <p className="label">Mend</p>
        <h1 className={styles.h1}>Fix renewal alerts for Acme Ltd</h1>
        <p className={styles.say}>
          Stripe moved where the subscription lives. Mend's tested fix reads it from the new place.
        </p>
        <div className="msg" role="img" aria-label="After the fix: Renewal due: Acme Ltd, £1,200, 14 Dec">
          <span className="av" aria-hidden="true">R</span>
          <p className="who">Renewals alert <small>Tomorrow 8:00 am</small></p>
          <p className="say">Renewal due: <span className="good">Acme Ltd · £1,200 · 14 Dec</span></p>
        </div>
        <ProofReplay runs={proof.runs} before="undefined" after={FIXED_TEXT} onDone={() => setArmed(true)} />
        <p className={styles.meta}>Fix {demoFix._id} · Proof {proof._id}</p>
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
