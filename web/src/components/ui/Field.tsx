import type { InputHTMLAttributes } from "react";
import styles from "./Field.module.css";

type Props = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string };

/** Labelled text input; the hint shows under the field in ink-2. */
export function Field({ label, hint, id, ...rest }: Props) {
  const fieldId = id ?? label.toLowerCase().replace(/\W+/g, "-");
  return (
    <div className={styles.field}>
      <label htmlFor={fieldId}>{label}</label>
      <input id={fieldId} {...rest} />
      {hint ? <p className={styles.hint}>{hint}</p> : null}
    </div>
  );
}
