import { useState } from "react";
import { SettingsNav } from "./nav.tsx";
import styles from "./policy.module.css";

/**
 * Settings — approval policy (#254). The quorum already exists in the backend:
 * src/approve/quorum.ts holds the first approval until a second, different
 * person approves (`required: 2`), while a rejection always goes through alone.
 * The product API has no /api/policy endpoint yet — TODO: persist this via the
 * product API when one lands (#149).
 */
export function ApprovalPolicy() {
  const [twoPerson, setTwoPerson] = useState(true); // backend quorum default: required = 2

  return (
    <section className={styles.page}>
      <SettingsNav />
      <h1 className={styles.title}>Approvals</h1>
      <p className={styles.lede}>who can say yes to a fix</p>
      <label className={styles.toggle}>
        <input
          type="checkbox"
          className={styles.box}
          checked={twoPerson}
          onChange={(event) => setTwoPerson(event.target.checked)}
        />
        <span className={styles.track} aria-hidden="true" />
        <span>Two people must approve</span>
      </label>
      <p className={styles.note} aria-live="polite">
        {twoPerson
          ? "The first yes puts the fix on hold. A second, different person has to approve it before Mend changes anything — but one person can still reject on their own."
          : "One person's yes ships the fix straight away."}
      </p>
    </section>
  );
}
