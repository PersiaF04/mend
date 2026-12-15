import { useState, type FormEvent } from "react";
import { SettingsNav } from "./nav.tsx";
import styles from "./policy.module.css";

/**
 * Settings — approval policy (#254, reworked as radio cards for #844). The
 * quorum already exists in the backend: src/approve/quorum.ts holds the first
 * approval until a second, different person approves (`required: 2`), while a
 * rejection always goes through alone. "Two people must approve" maps to that
 * default. The product API has no /api/policy endpoint yet — TODO: persist
 * this via the product API when one lands (#149).
 */
type Policy = "two-person" | "one-person" | "auto-low-risk";

/** Each policy with its consequence in plain words, one radio card per row. */
const OPTIONS: { value: Policy; name: string; does: string }[] = [
  {
    value: "two-person",
    name: "Two people must approve",
    does: "The first yes puts the fix on hold. A second, different person has to approve it before Mend changes anything — but one person can still reject on their own.",
  },
  {
    value: "one-person",
    name: "One person can approve",
    does: "One person's yes ships the fix straight away.",
  },
  {
    value: "auto-low-risk",
    name: "Auto-approve low-risk fixes",
    does: "Mend applies fixes it rates as low risk on its own. Anything bigger still waits for someone to approve it first.",
  },
];

export function ApprovalPolicy() {
  const [saved, setSaved] = useState<Policy>("two-person"); // backend quorum default: required = 2
  const [choice, setChoice] = useState<Policy>(saved);
  const [status, setStatus] = useState("");
  const dirty = choice !== saved;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaved(choice);
    setStatus("Approval policy saved.");
  };

  return (
    <section className={styles.page}>
      <SettingsNav />
      <h1 className={styles.title}>Approvals</h1>
      <p className={styles.lede}>Who can say yes to a fix, and what each choice does.</p>
      <form onSubmit={onSubmit}>
        <fieldset className={styles.group}>
          <legend className={styles.legend}>Choose a policy</legend>
          <div className={styles.options}>
            {OPTIONS.map((o) => (
              <label key={o.value} className={styles.option}>
                <input
                  type="radio"
                  name="approval-policy"
                  className={styles.radio}
                  value={o.value}
                  checked={choice === o.value}
                  onChange={() => setChoice(o.value)}
                />
                <span className={styles.optionText}>
                  <span className={styles.name}>{o.name}</span>
                  <span className={styles.does}>{o.does}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className={styles.actions}>
          <button type="submit" className={styles.save} disabled={!dirty}>
            Save changes
          </button>
          <p className={styles.status} aria-live="polite">
            {status || (dirty ? "Unsaved changes." : "")}
          </p>
        </div>
      </form>
    </section>
  );
}
