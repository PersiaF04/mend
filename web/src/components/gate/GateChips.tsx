import styles from "./GateChips.module.css";

/** The auto-fix gate as data (#729): every value is a real engine check, exposed
 * on the incident doc and the SSE `autofix` event. */
export interface FixGate {
  sameVendor?: boolean;
  sameFieldSignature?: boolean;
  priorFixApprovedBy?: string;
  priorFixApprovedAt?: string;
  proofOnThisWorkflow?: string | { passed?: number; total?: number };
  undoReady?: boolean;
}

const time = (iso: string) => {
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? "" : t.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
};

const proofText = (p: FixGate["proofOnThisWorkflow"]) =>
  typeof p === "string" ? p : p && p.passed != null && p.total != null ? `${p.passed}/${p.total}` : "";

/**
 * One row of checks on the auto-fix card: "same vendor · same field · approved by
 * Persia 19:05 · proof 50/50 on this workflow · undo ready". Every chip lit means
 * Mend acted on its own; any dim chip turns the card to "Needs approval".
 * Renders nothing until the engine sends a gate.
 */
export function GateChips({ gate }: { gate?: FixGate | null }) {
  if (!gate) return null;
  const proof = proofText(gate.proofOnThisWorkflow);
  const at = gate.priorFixApprovedAt ? time(gate.priorFixApprovedAt) : "";
  const chips: [on: boolean, text: string][] = [
    [gate.sameVendor === true, "same vendor"],
    [gate.sameFieldSignature === true, "same field"],
    [!!gate.priorFixApprovedBy, `approved by ${gate.priorFixApprovedBy ?? "—"}${at ? " " + at : ""}`],
    [!!proof, `proof ${proof || "—"} on this workflow`],
    [gate.undoReady === true, "undo ready"],
  ];
  const allPass = chips.every(([on]) => on);
  return (
    <section className={styles.card} aria-label="Checks before Mend fixed it">
      <p className={allPass ? styles.ok : styles.needs}>
        {allPass ? "Mend fixed it on its own — every check passed." : "Needs approval"}
      </p>
      <ul className={styles.chips}>
        {chips.map(([on, text]) => (
          <li key={text} className={on ? styles.chip : styles.chipOff}>
            {text}
          </li>
        ))}
      </ul>
    </section>
  );
}
