import NumberFlow, { type Format } from "@number-flow/react";
import styles from "./motion.module.css";
import { useReducedMotion } from "./useReducedMotion.ts";

export type CountUpProps = {
  value: number;
  format?: Format;
  locales?: Intl.LocalesArgument;
  prefix?: string;
  suffix?: string;
  className?: string;
};

/** The --dur-count token parsed to ms (300 fallback) for the WAAPI timings. */
function countDuration(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--dur-count").trim();
  const ms = raw.endsWith("ms") ? Number.parseFloat(raw) : Number.parseFloat(raw) * 1000;
  return Number.isFinite(ms) && ms > 0 ? ms : 300;
}

/**
 * A live count that rolls digit-by-digit to its new value over --dur-count
 * (300ms) instead of jumping (#938). With prefers-reduced-motion the new value
 * renders instantly — no NumberFlow element is mounted.
 */
export function CountUp({ value, format, locales, prefix, suffix, className }: CountUpProps) {
  const cls = [styles.count, className].filter(Boolean).join(" ");
  if (useReducedMotion()) {
    return (
      <span className={cls}>
        {prefix}
        {new Intl.NumberFormat(locales, format).format(value)}
        {suffix}
      </span>
    );
  }
  const timing = { duration: countDuration(), easing: "cubic-bezier(.2, .7, .2, 1)" };
  return (
    <NumberFlow
      className={cls}
      value={value}
      format={format}
      locales={locales}
      prefix={prefix}
      suffix={suffix}
      transformTiming={timing}
      spinTiming={timing}
      opacityTiming={{ duration: timing.duration, easing: "ease-out" }}
      willChange
    />
  );
}
