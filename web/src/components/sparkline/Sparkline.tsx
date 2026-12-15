import { scaleLinear } from "@visx/scale";
import { LinePath } from "@visx/shape";
import styles from "./Sparkline.module.css";

/** One day of a reliability series (#468). */
export interface ReliabilityPoint { day: string; runs: number; failed: number; uptime: number; uptime7d: number }

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Fixed-size 30-day uptime line (300×48), a red dot on each day with a failed
 * run, and a vertical rule on `breakDay` (YYYY-MM-DD) when it's in the window. */
export function Sparkline({ series, breakDay, label = "30-day uptime trend" }: {
  series: ReliabilityPoint[];
  breakDay?: string;
  label?: string;
}) {
  const days = series.slice(-30);
  if (days.length === 0) return null;
  const x = scaleLinear({ domain: [0, Math.max(1, days.length - 1)], range: [2, 298] });
  const y = scaleLinear({ domain: [0, 1], range: [44, 4] });
  const breakIdx = breakDay ? days.findIndex((p) => p.day === breakDay) : -1;
  return (
    <svg className={styles.spark} viewBox="0 0 300 48" role="img" aria-label={label}>
      <LinePath data={days} x={(_, i) => x(i)} y={(p) => y(clamp01(p.uptime7d))} className={styles.line} />
      {breakIdx >= 0 ? <line className={styles.break} x1={x(breakIdx)} x2={x(breakIdx)} y1={2} y2={46} /> : null}
      {days.map((p, i) => (p.failed > 0 ? <circle key={p.day} className={styles.dip} cx={x(i)} cy={y(clamp01(p.uptime7d))} r={3} /> : null))}
    </svg>
  );
}
