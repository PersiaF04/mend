import type { ReactNode } from "react";
import styles from "./motion.module.css";

export type NewRowProps = {
  children: ReactNode;
  /** Element to render — use "li" inside <ul>/<ol>. */
  as?: "div" | "li";
  className?: string;
};

/**
 * Wraps a row that just arrived from the live stream: it slides in at the top
 * over --dur-row (200ms). Reduced motion: it appears instantly. Wrap only the
 * newly inserted row — replaying it on every render would re-animate.
 */
export function NewRow({ children, as: Tag = "div", className }: NewRowProps) {
  return <Tag className={[styles.newRow, className].filter(Boolean).join(" ")}>{children}</Tag>;
}
