import { EventRail } from "../rail/EventRail.tsx";
import { relativeTime } from "../../lib/time.ts";
import type { WatchSummary } from "../../lib/hooks.ts";
import styles from "./WatchAside.module.css";

/** #809: the right rail of the 8/4 product split — what Mend checked today and
 * the live Atlas write rail. Real numbers only; a wait says so. */
export function WatchAside({ watch }: { watch: WatchSummary | null }) {
  return (
    <div className={styles.aside}>
      <section className={styles.today} aria-label="What Mend checked today">
        <h2 className={styles.todayTitle}>Today</h2>
        {watch ? (
          <p className={styles.todaySum}>
            {watch.runsCheckedToday} runs checked · {watch.outputsCheckedToday} outputs read ·{" "}
            {watch.wrongToday ? <b className={styles.wrong}>{watch.wrongToday} wrong</b> : "nothing wrong"}
            {watch.lastCheckedAt ? ` · last ${relativeTime(watch.lastCheckedAt)}` : ""}
          </p>
        ) : (
          <p className={styles.todaySum}>Waiting for the first check…</p>
        )}
      </section>
      <EventRail />
    </div>
  );
}
