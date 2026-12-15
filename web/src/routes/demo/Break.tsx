import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { Proof } from "@core/types";
import { demoImpacts, demoProof } from "../../fixtures/demo.ts";
import { apiPost } from "../../lib/api.ts";
import { useImpacts, useProof } from "../../lib/hooks.ts";

/**
 * The proof on screen (#640): `?proof=<id>` reads a stored one; otherwise, signed in,
 * Mend proves the structural fix for the first impacted workflow on its recorded runs.
 * The fixture shows only while loading or when the API is unreachable.
 */
function useBreakProof(): Proof {
  const [params] = useSearchParams();
  const stored = useProof(params.get("proof") ?? undefined, null);
  const { data: impacts, state } = useImpacts(demoImpacts);
  const workflowId = !params.get("proof") && state === "live" ? impacts[0]?.workflowId : undefined;
  const [proved, setProved] = useState<Proof | null>(null);
  useEffect(() => {
    if (!workflowId) return;
    let alive = true;
    apiPost<Proof>("/api/proofs", { workflowId, fix: "structural" }).then((p) => alive && setProved(p), () => undefined);
    return () => {
      alive = false;
    };
  }, [workflowId]);
  return stored.data ?? proved ?? demoProof;
}
import styles from "./Break.module.css";

export function Break() {
  const proof = useBreakProof();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const approve = async () => {
    setBusy(true);
    await apiPost("/api/approvals", { proofId: proof._id, by: "demo" }).catch(() => undefined);
    navigate("/fixed");
  };

  return (
    <section className={styles.page}>
      <Link className={styles.back} to="/">← Home</Link>
      <div className={styles.head}>
        <h1 className={styles.h1}>Your renewal alerts have said “undefined” since Tuesday.</h1>
      </div>
      <div className={styles.grid}>
        <section aria-label="The message before and after the fix">
          <p className="label"><span className="dot bad" aria-hidden="true"></span>What your team got in Slack #renewals</p>
          <div className="msg" role="img" aria-label="Before: Renewal due: undefined">
            <span className="av" aria-hidden="true">R</span>
            <p className="who">Renewals alert <small>Today 8:00 am</small></p>
            <p className="say">Renewal due: <span className="bad">undefined</span></p>
          </div>
          <div className={styles.stitch} aria-hidden="true">
            <svg viewBox="0 0 120 28"><path d="M4 14 l10 -9 l10 18 l10 -18 l10 18 l10 -18 l10 18 l10 -9" fill="none" stroke="var(--thread)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </div>
          <p className="label"><span className="dot ok" aria-hidden="true"></span>What they’ll get with Mend’s fix</p>
          <div className="msg" role="img" aria-label="After: Renewal due: Acme Ltd, £1,200, 14 Dec">
            <span className="av" aria-hidden="true">R</span>
            <p className="who">Renewals alert <small>Tomorrow 8:00 am</small></p>
            <p className="say">Renewal due: <span className="good">Acme Ltd · £1,200 · 14 Dec</span></p>
          </div>
          <p className={styles.why}>
            Why: on Tuesday Stripe, where your payments live, moved the subscription details to a new place.
            The alert kept looking in the old place and found nothing.
          </p>
        </section>

        <aside className={styles.decide} aria-label="Decide">
          <p className={styles.proof}>
            Tested on your last {proof.runs.length} renewal alerts. <b>All {proof.passed} now come out right.</b>
          </p>
          <div className={styles.strip} role="img" aria-label={`${proof.passed} of ${proof.runs.length} test alerts came out right`}>
            {proof.runs.slice(0, 20).map((r) => (
              <i key={r.runId} className={r.passed ? styles.cellOk : styles.cellBad} />
            ))}
          </div>
          <p className={styles.stripNote}>Tested privately. Nothing was sent to your team.</p>
          <div className={styles.actions}>
            <button className="btn primary" type="button" onClick={approve} disabled={busy}>
              {busy ? "Applying…" : "Approve fix"}
            </button>
            <button className="btn ghost" type="button" onClick={() => navigate("/")}>Not now</button>
          </div>
          <p className={styles.after}>You can undo it for 10 minutes after.</p>
          <details>
            <summary className={styles.summary}>Details</summary>
            <div className={styles.tech}>
              <p>Stripe API version <code>2025-03-31.basil</code> removed <code>invoice.subscription</code>. Mend changed one field in the step “Pick subscription”:</p>
              <pre><span className={styles.del}>- {"{{ $json.subscription }}"}</span>
<span className={styles.add}>+ {"{{ $json.parent.subscription_details.subscription }}"}</span></pre>
              <p>Checked against the last {proof.runs.length} recorded executions in a sandbox: {proof.passed} of {proof.runs.length} produced a subscription ID.</p>
            </div>
          </details>
        </aside>
      </div>
    </section>
  );
}
