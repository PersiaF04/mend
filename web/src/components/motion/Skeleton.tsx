import styles from "./motion.module.css";

export type SkeletonProps = {
  /** Final layout box — px number or any CSS length — so nothing shifts when content lands. */
  width: number | string;
  height: number | string;
  radius?: number | string;
  /** Loading text announced via role="status"; omit to stay aria-hidden. */
  label?: string;
  className?: string;
};

const len = (v: number | string) => (typeof v === "number" ? `${v}px` : v);

/** Loading placeholder sized to the content it replaces (#938). */
export function Skeleton({ width, height, radius, label, className }: SkeletonProps) {
  const cls = [styles.skeleton, className].filter(Boolean).join(" ");
  const style = {
    width: len(width),
    height: len(height),
    borderRadius: radius === undefined ? undefined : len(radius),
  };
  if (label) {
    return (
      <span className={cls} style={style} role="status">
        <span className={styles.srOnly}>{label}</span>
      </span>
    );
  }
  return <span className={cls} style={style} aria-hidden="true" />;
}
