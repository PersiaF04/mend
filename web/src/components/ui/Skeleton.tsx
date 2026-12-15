import styles from "./Skeleton.module.css";

/** Loading placeholder blocks; the shimmer is CSS-only and respects reduced motion. */
export function Skeleton({ shape = "line", className = "" }: { shape?: "line" | "block" | "avatar"; className?: string }) {
  return <span aria-hidden className={[styles.skel, styles[shape], className].filter(Boolean).join(" ")} />;
}
