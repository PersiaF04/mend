import styles from "./Button.module.css";

type Variant = "primary" | "ghost" | "danger";

/** The kit button — one element, three intents, touch-sized for 390px. */
export function Button({
  variant = "primary",
  small = false,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; small?: boolean }) {
  const cls = [styles.btn, styles[variant], small ? styles.sm : "", className].filter(Boolean).join(" ");
  return <button className={cls} type="button" {...props} />;
}
