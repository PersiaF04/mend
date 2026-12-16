import { Link } from "react-router-dom";
import { demoImpacts, demoFix, demoProof, demoWorkflows } from "../../fixtures/demo.ts";
import styles from "./IncidentWindow.module.css";

/** The floating Mend window over the strands (#943, DESIGN.md): the real fixture incident —
 *  what n8n reported vs what the client got, the cause diff, the 50/50 proof and Approve.
 *  `fixed` swaps the pill to "Fixed · approved" once the live demo is approved. */
export function IncidentWindow({ fixed = false }: { fixed?: boolean }) {
  const incident = demoImpacts[0]!;
  const workflow = demoWorkflows.find((w) => w._id === incident.workflowId)!;
  const patch = demoFix.patches[0]!;
  return (
    <div className={styles.win} role="img" aria-label={`Mend: the ${workflow.name} workflow for ${workflow.client}, a broken run caught and a fix waiting for approval`}>
      <div className={styles.top}>
        <span className={styles.dots}><i /><i /><i /></span>
        <span className={styles.crumb}>{workflow.client} <b>/</b> {workflow.name} <b>/</b> {incident.severity} impact</span>
        <span className={`${styles.pill} ${fixed ? styles.pillFixed : ""}`}>
          {fixed ? "Fixed · approved" : `Broken since ${new Date(incident.detectedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`}
        </span>
      </div>
      <div className={styles.body}>
        <nav className={styles.side} aria-label="Workflows">
          <p className={styles.sideH}>Workflows</p>
          {demoWorkflows.slice(0, 5).map((w) => (
            <span key={w._id} className={w._id === workflow._id ? styles.on : styles.off}>
              {w.name} <em>{w.platform}</em>
            </span>
          ))}
        </nav>
        <div className={styles.main}>
          <div className={styles.cmp}>
            <div>
              <p className={styles.lbl}>What {incident.platform} reported</p>
              <p className={styles.ok}>✓ Success</p>
            </div>
            <div>
              <p className={styles.lbl}>What the client got</p>
              <p className={styles.msg}>Renewal due: <s>undefined</s></p>
            </div>
          </div>
          <div className={styles.cause}>
            <p className={styles.lbl}>Cause, read from the vendor's changelog</p>
            <code><span className={styles.del}>− {patch.before}</span><span className={styles.add}>+ {patch.after}</span></code>
          </div>
          <div className={styles.proof}>
            <div className={styles.bar}><span style={{ "--w": `${(demoProof.passed / demoProof.runs.length) * 100}%` } as never} /></div>
            <p><b>{demoProof.passed} / {demoProof.runs.length}</b> past runs pass with the fix · <b>0</b> messages sent</p>
            <Link className={styles.approve} to="/approve">Approve fix</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
