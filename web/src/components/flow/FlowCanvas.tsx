import { Fragment } from "react";
import { useEvents } from "../../lib/useEvents.ts";
import styles from "./FlowCanvas.module.css";

export type FlowNode = {
  label: string;
  sub?: string;
  mark?: "n8n" | "make" | "zapier";
};

/**
 * The automation itself: nodes from the real workflow definition, edges between
 * them. `failEdge` is the edge carrying the broken field — it sits torn, and a
 * pulse crosses it only when a real /api/events frame arrives (never on a timer).
 * An `approved` event flips it to held-green for good.
 */
export function FlowCanvas({ nodes, failEdge, note }: { nodes: FlowNode[]; failEdge: number; note?: string }) {
  const { events, state } = useEvents(12);
  const applied = events.some((e) => e.stage === "approved");
  const latest = events[0];
  // Remount key: each new frame replays the pulse; no frames, no motion.
  const pulseKey = latest ? `${latest.stage}:${JSON.stringify(latest.doc).slice(0, 40)}` : "idle";

  return (
    <div className={styles.canvas}>
      <div
        className={styles.flow}
        role="img"
        aria-label={`The workflow: ${nodes.map((n) => n.label).join(", ")} — the ${nodes[failEdge - 1]?.label} to ${nodes[failEdge]?.label} edge ${applied ? "is fixed" : "is broken"}`}
      >
        {nodes.map((n, i) => (
          <Fragment key={n.label}>
            {i > 0 && (
              <div className={`${styles.edge} ${i === failEdge ? (applied ? styles.edgeFixed : styles.edgeBroken) : ""}`}>
                {i === failEdge && latest ? <span key={pulseKey} className={styles.edgePulse} /> : null}
                {i === failEdge && !applied ? <span className={styles.edgeTag} aria-hidden="true">× Broken</span> : null}
              </div>
            )}
            <div className={styles.node}>
              {n.mark ? <span className={`${styles.mark} ${styles[`mark_${n.mark}`]}`} aria-hidden="true">{n.mark === "make" ? "M" : n.mark === "zapier" ? "Z" : "n8n"}</span> : null}
              <span className={styles.nodeLabel}>{n.label}</span>
              {n.sub ? <span className={styles.nodeSub}>{n.sub}</span> : null}
            </div>
          </Fragment>
        ))}
      </div>
      {applied ? (
        <p className={`${styles.status} ${styles.fixed}`}><b>Fixed</b> — it sends the right details again.</p>
      ) : (note ?? "This is where the details went missing.") ? (
        <p className={styles.status}>{note ?? "This is where the details went missing."}{state === "live" ? "" : " (reconnecting)"}</p>
      ) : null}
    </div>
  );
}
