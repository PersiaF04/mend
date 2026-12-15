import { useId } from "react";
import styles from "./Field.module.css";

/** Label + input + hint/error row; wires aria-describedby for the hint and error. */
export function Field({
  label,
  required = false,
  hint,
  error,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  const id = useId();
  const desc = id + "-desc";
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
        {required ? <span className={styles.req}> *</span> : null}
      </label>
      <input
        id={id}
        className={[styles.input, error ? styles.invalid : ""].filter(Boolean).join(" ")}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={hint || error ? desc : undefined}
        {...props}
      />
      {error ? (
        <p className={styles.errorText} id={desc} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className={styles.hint} id={desc}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
