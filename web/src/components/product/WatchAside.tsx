import { EventRail } from "../rail/EventRail.tsx";
import { relativeTime } from "../../lib/time.ts";
import { CountUp, Skeleton } from "../motion/index.ts";
import type { WatchSummary } from "../../lib/hooks.ts";
import styles from "./WatchAside.module.css";

/** #809 + #941: the right rail of the 8/4 product split — what Mend checked
 * today, then the live Atlas write rail. Real numbers only, rolling with
 * CountUp as checks land (#988); while the first summary is on its way the
 * section keeps its shape with Skeleton bars (#886). */
export function WatchAside({ watch }: { watch: WatchSummary | null }) {
  return (
    <div className={styles.aside}>
      <section className={styles.today} aria-label="What Mend checked today">
        <h2 className={styles.todayTitle}>Today</h2>
        {watch ? (
          <p className={styles.todaySum}>
            <b><CountUp value={watch.runsCheckedToday} /></b> runs checked · <b><CountUp value={watch.outputsCheckedToday} /></b> outputs read ·{" "}
            {watch.wrongToday ? <b className={styles.wrong}><CountUp value={watch.wrongToday} suffix=" wrong" /></b> : "nothing wrong"} · last checked{" "}
            {watch.lastCheckedAt ? relativeTime(watch.lastCheckedAt) : "just now"}
          </p>
        ) : (
          <div className={styles.calm}>
            <Skeleton width="100%" height={14} label="Waiting for the first check." />
            <Skeleton width="76%" height={14} />
            <Skeleton width="48%" height={14} />
          </div>
        )}
      </section>
      <div className={styles.rail}>
        <EventRail />
        <p className={styles.railEmpty}>The first Atlas write will land here, live.</p>
      </div>
    </div>
  );
}
