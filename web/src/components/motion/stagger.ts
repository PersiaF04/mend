import styles from "./motion.module.css";

export const STAGGER_STEP_MS = 20;
export const STAGGER_MAX_ROWS = 8;

/** Row `index` delay: 20ms per row, capped so rows past 8 share the last slot. */
export const staggerDelay = (index: number) =>
  Math.min(Math.max(index, 0), STAGGER_MAX_ROWS - 1) * STAGGER_STEP_MS;

/**
 * First-load row stagger (#938). Spread `row(i)` onto each list row; the CSS
 * animation only plays on first mount, so updates never re-stagger.
 */
export function useStagger() {
  const row = (index: number) => ({
    className: styles.staggerItem,
    style: { animationDelay: `${staggerDelay(index)}ms` },
  });
  return { row };
}
