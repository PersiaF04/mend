import type { StageInvestigation } from "@core/types";
import styles from "./InvestigationPanel.module.css";

/** What AutoCua found on the vendor's changelog (#952): the answer in one line, the quote
 *  it read, and where it read it — live or recorded. Slides in with the `investigated` frame. */
export function InvestigationPanel({ inv }: { inv: StageInvestigation }) {
  return (
    <section className={styles.panel} aria-label="AutoCua read the vendor's changelog">
      <header className={styles.head}>
        <h3 className={styles.h}>AutoCua read the vendor's changelog</h3>
        <span className={styles.tag}>{inv.via === "autocua" ? "Live browser" : "Recorded"}</span>
      </header>
      <p className={styles.answer}>{inv.answer}</p>
      {inv.quote && <blockquote className={styles.quote}>{inv.quote}</blockquote>}
      <a className={styles.src} href={inv.sourceUrl} target="_blank" rel="noreferrer">
        Source: {inv.sourceUrl.replace(/^https?:\/\//, "")}
      </a>
    </section>
  );
}
